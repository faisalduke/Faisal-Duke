"""LinkedIn company page, via LinkedIn's official Community Management API.

Docs: https://learn.microsoft.com/linkedin/marketing/community-management/
LinkedIn must approve your app for the Community Management API first.
LinkedIn offers no API for page messages, so only comments show in the inbox.
"""
from datetime import datetime, timedelta, timezone
from urllib.parse import quote, urlencode

from ..config import settings
from .base import Platform, PlatformError, check, expires_from, expires_within, http

REST = "https://api.linkedin.com/rest"
SCOPES = ["r_organization_social", "w_organization_social", "rw_organization_admin"]


class LinkedIn(Platform):
    name = "linkedin"
    label = "LinkedIn"
    color = "#0a66c2"
    can_text = True
    can_image = True
    can_comments = True
    char_limit = 3000
    limits_note = "Posts as your company page: text, or text with one photo. Video is not supported here."

    def configured(self) -> bool:
        return bool(settings.linkedin_client_id and settings.linkedin_client_secret)

    def headers(self, acc) -> dict:
        return {"Authorization": f"Bearer {acc['access_token']}",
                "LinkedIn-Version": settings.linkedin_api_version,
                "X-Restli-Protocol-Version": "2.0.0"}

    def org_urn(self, acc) -> str:
        return f"urn:li:organization:{acc['account_id']}"

    def auth_url(self, state: str) -> str:
        return "https://www.linkedin.com/oauth/v2/authorization?" + urlencode({
            "response_type": "code",
            "client_id": settings.linkedin_client_id,
            "redirect_uri": settings.redirect_uri(self.name),
            "scope": " ".join(SCOPES),
            "state": state,
        })

    def _token(self, data: dict) -> dict:
        with http() as c:
            body = check(c.post("https://www.linkedin.com/oauth/v2/accessToken", data={
                "client_id": settings.linkedin_client_id,
                "client_secret": settings.linkedin_client_secret, **data}))
        return {"access_token": body["access_token"],
                "refresh_token": body.get("refresh_token"),
                "expires_at": expires_from(body.get("expires_in"))}

    def exchange_code(self, code: str) -> dict:
        fields = self._token({"grant_type": "authorization_code", "code": code,
                              "redirect_uri": settings.redirect_uri(self.name)})
        with http() as c:
            org_id = settings.linkedin_org_id
            if not org_id:
                acls = check(c.get(f"{REST}/organizationAcls", headers=self.headers(fields), params={
                    "q": "roleAssignee", "role": "ADMINISTRATOR", "state": "APPROVED"}))
                elements = acls.get("elements", [])
                if not elements:
                    raise PlatformError("This LinkedIn user is not an admin of any company page.")
                org_id = elements[0]["organization"].rsplit(":", 1)[-1]
            org = check(c.get(f"{REST}/organizations/{org_id}", headers=self.headers(fields)))
        fields.update(account_id=str(org_id), username=org.get("localizedName") or f"Page {org_id}")
        return fields

    def refresh(self, acc: dict) -> dict | None:
        if not acc.get("refresh_token") or not expires_within(acc, timedelta(days=7)):
            return None
        return self._token({"grant_type": "refresh_token", "refresh_token": acc["refresh_token"]})

    def fetch_stats(self, acc: dict) -> dict:
        urn = self.org_urn(acc)
        with http() as c:
            size = check(c.get(f"{REST}/networkSizes/{quote(urn, safe='')}", headers=self.headers(acc),
                               params={"edgeType": "COMPANY_FOLLOWED_BY_MEMBER"}))
            stats = check(c.get(f"{REST}/organizationalEntityShareStatistics", headers=self.headers(acc),
                                params={"q": "organizationalEntity", "organizationalEntity": urn}))
        total = (stats.get("elements") or [{}])[0].get("totalShareStatistics", {})
        return {"followers": size.get("firstDegreeSize"), "posts_count": None,
                "likes": total.get("likeCount"), "comments": total.get("commentCount"),
                "views": total.get("impressionCount")}

    def fetch_inbox(self, acc: dict) -> list[dict]:
        urn = self.org_urn(acc)
        items = []
        with http() as c:
            posts = check(c.get(f"{REST}/posts", headers=self.headers(acc), params={
                "author": urn, "q": "author", "count": 10})).get("elements", [])
            for p in posts:
                post_urn = p["id"]
                body = check(c.get(f"{REST}/socialActions/{quote(post_urn, safe='')}/comments",
                                   headers=self.headers(acc)))
                for cm in body.get("elements", []):
                    if cm.get("actor") == urn:
                        continue
                    created = (cm.get("created") or {}).get("time")
                    items.append({
                        "kind": "comment",
                        "external_id": cm.get("commentUrn") or cm.get("$URN") or str(cm.get("id")),
                        "parent_id": post_urn,
                        "author": "LinkedIn member",
                        "text": (cm.get("message") or {}).get("text"),
                        "created_at": datetime.fromtimestamp(created / 1000, timezone.utc).isoformat()
                        if created else None,
                        "permalink": f"https://www.linkedin.com/feed/update/{post_urn}/",
                    })
        return items

    def publish(self, acc, text, media_path, media_type, media_url) -> dict:
        self.check_media(text, media_type)
        urn = self.org_urn(acc)
        body = {
            "author": urn,
            "commentary": text,
            "visibility": "PUBLIC",
            "distribution": {"feedDistribution": "MAIN_FEED", "targetEntities": [],
                             "thirdPartyDistributionChannels": []},
            "lifecycleState": "PUBLISHED",
            "isReshareDisabledByAuthor": False,
        }
        with http() as c:
            if media_type == "image":
                init = check(c.post(f"{REST}/images", params={"action": "initializeUpload"},
                                    headers=self.headers(acc),
                                    json={"initializeUploadRequest": {"owner": urn}}))["value"]
                with open(media_path, "rb") as f:
                    up = c.put(init["uploadUrl"], content=f.read(),
                               headers={"Authorization": f"Bearer {acc['access_token']}"})
                if up.status_code >= 400:
                    raise PlatformError(f"LinkedIn image upload failed (HTTP {up.status_code}).")
                body["content"] = {"media": {"id": init["image"]}}
            resp = c.post(f"{REST}/posts", headers=self.headers(acc), json=body)
            check(resp)
        post_id = resp.headers.get("x-restli-id") or resp.headers.get("x-linkedin-id")
        return {"id": post_id, "url": f"https://www.linkedin.com/feed/update/{post_id}/" if post_id else None}

    def reply(self, acc, item, text) -> None:
        urn = self.org_urn(acc)
        with http() as c:
            check(c.post(f"{REST}/socialActions/{quote(item['parent_id'], safe='')}/comments",
                         headers=self.headers(acc), json={
                             "actor": urn, "object": item["parent_id"],
                             "parentComment": item["external_id"], "message": {"text": text}}))
