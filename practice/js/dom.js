// writing the same text again would make the browser lay the page out for nothing
export function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}
