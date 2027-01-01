// The controls of the scale tab that come more than once: a row of buttons with one chosen, and a slider.

// value: which button is chosen at first. nameOf(button): what it stands for.
export function bindChoice(buttons, { value, nameOf, onChoose }) {
  const show = (chosen) => {
    for (const b of buttons) b.setAttribute('aria-pressed', String(nameOf(b) === chosen));
  };
  for (const b of buttons) {
    b.addEventListener('click', () => {
      show(nameOf(b));
      onChoose(nameOf(b));
    });
  }
  show(value);
}

// value: where the slider starts. onInput(value) runs when the player moves it.
export function bindSlider(input, output, { value, format, onInput }) {
  const show = () => {
    output.textContent = format(Number(input.value));
    // how much of the track is filled; the style sheet paints it
    input.style.setProperty('--fill', `${((input.value - input.min) / (input.max - input.min)) * 100}%`);
  };
  input.value = String(value);
  show();
  input.addEventListener('input', () => {
    show();
    onInput(Number(input.value));
  });
}
