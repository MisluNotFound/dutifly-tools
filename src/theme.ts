const query = new URLSearchParams(location.search);
export const embed = query.get("embed") === "1";
document.documentElement.classList.toggle("embed", embed);

const select = document.querySelector<HTMLSelectElement>("#theme")!;
const requested = query.get("theme");
select.value = requested && ["dark", "light", "auto"].includes(requested)
  ? requested
  : embed ? "light" : "auto";
function applyTheme() {
  document.documentElement.dataset.theme = select.value;
}
applyTheme();
select.addEventListener("change", applyTheme);
