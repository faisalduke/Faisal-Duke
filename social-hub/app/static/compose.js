// Live character count and warnings on the New post page.
const text = document.getElementById("text");
const media = document.getElementById("media");
const count = document.getElementById("count");
const warn = document.getElementById("warn");
const boxes = [...document.querySelectorAll('input[name="platforms"]')];

function check() {
  const chosen = boxes.filter(b => b.checked);
  const file = media.files[0];
  const kind = !file ? "text" : (/\.mp4$/i.test(file.name) ? "video" : "image");
  const limit = Math.min(...chosen.map(b => +b.dataset.limit), Infinity);
  count.textContent = isFinite(limit) ? `${text.value.length} / ${limit}` : `${text.value.length}`;
  const problems = [];
  for (const b of chosen) {
    const name = b.closest("label").querySelector("b").textContent;
    if (b.dataset[kind] !== "1") {
      problems.push(kind === "text" ? `${name} needs ${b.dataset.image === "1" ? "a photo or video" : "a video"}.` : `${name} can't take a ${kind} here.`);
    }
    if (text.value.length > +b.dataset.limit) problems.push(`${name}: too long (max ${b.dataset.limit}).`);
  }
  warn.hidden = !problems.length;
  warn.textContent = problems.join(" ");
}
[text, media, ...boxes].forEach(el => el.addEventListener("input", check));
media.addEventListener("change", check);
check();
