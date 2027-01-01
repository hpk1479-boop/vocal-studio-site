// The controls of the scale tab that come more than once: a row of buttons with one chosen, and a slider.

// value: which button is chosen at first. nameOf(button): what it stands for.
export function bindChoice(buttons, options) {
  bindRow(buttons, options, (pressed) => pressed);
}

// The same, but pressing the chosen one again lets go of it: then none is chosen, which is null.
export function bindOptionalChoice(buttons, options) {
  bindRow(buttons, options, (pressed, chosen) => (pressed === chosen ? null : pressed));
}

function bindRow(buttons, { value, nameOf, onChoose }, next) {
  let chosen = value;
  const show = () => {
    for (const b of buttons) b.setAttribute('aria-pressed', String(nameOf(b) === chosen));
  };
  for (const b of buttons) {
    b.addEventListener('click', () => {
      chosen = next(nameOf(b), chosen);
      show();
      onChoose(chosen);
    });
  }
  show();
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
