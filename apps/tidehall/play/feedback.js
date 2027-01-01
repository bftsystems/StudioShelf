import { el, btn } from './text.js'
import { EffectLayer, reduced } from './effects.js'
import * as sfx from './sfx.js'

const samples = [
  ['cast', 'Cast a spell'],
  ['mana', 'Tap for mana'],
  ['land', 'Play a land'],
  ['draw', 'Draw a card'],
  ['enter', 'Enter play'],
  ['ability', 'Use an ability'],
  ['attack', 'Attack'],
  ['block', 'Block'],
  ['hit', 'Lose life'],
  ['heal', 'Gain life'],
  ['counter', 'Add a counter'],
  ['token', 'Create a token'],
  ['fall', 'Graveyard'],
  ['exile', 'Exile'],
  ['turn', 'Your turn'],
]
export function feedbackOptions(game, keep) {
  const s = game.settings
  const status = el('small')
  const stage = el('div.effect-sample', { 'aria-hidden': 'true' })
  const preview = new EffectLayer(stage)
  const choice = el(
    'select',
    { 'aria-label': 'Preview action' },
    samples.map(([id, title]) => el('option', { value: id }, title)),
  )
  const volume = (key, label) => {
    const value = el('output', {}, sfx.sound[key] + '%')
    const input = el('input', {
      type: 'range',
      min: 0,
      max: 100,
      step: 1,
      value: sfx.sound[key],
      'aria-label': label,
      oninput: () => {
        sfx.setVolume(key, input.value)
        value.textContent = input.value + '%'
        update()
      },
      onchange: () => sfx.play(key === 'alerts' ? 'turn' : 'land', '', true),
    })
    return el('label.mix-control', {}, el('span', {}, label), input, value)
  }
  const toggle = el('input', {
    type: 'checkbox',
    checked: sfx.sound.on,
    onchange: () => {
      sfx.setSound(toggle.checked)
      update()
      if (toggle.checked) sfx.play('tap', '', true)
    },
  })
  const sliders = el('div', {}, volume('volume', 'Game sounds'), volume('alerts', 'Turn alerts'))
  const modes = el('div.segments', { role: 'group', 'aria-label': 'Visual effects' })
  const options = ['Off', 'Subtle', 'Full']
  function update() {
    const mode = s.effects === false ? 0 : s.subtle ? 1 : 2
    Array.from(modes.children).forEach((b, i) => {
      b.classList.toggle('on', mode === i)
      b.setAttribute('aria-pressed', String(mode === i))
    })
    for (const input of sliders.querySelectorAll('input')) input.disabled = !sfx.sound.on
    status.textContent = (reduced() ? 'Reduced motion' : options[mode]) + ' · ' + (sfx.sound.on ? sfx.sound.volume + '%' : 'Muted')
  }
  const sample = () => {
    const kind = choice.value
    preview.stop()
    sfx.play(kind, 'U', true)
    if (s.effects !== false && !reduced()) {
      const w = stage.clientWidth,
        y = stage.clientHeight * 0.5
      preview.emit({ kind, hue: kind === 'mana' ? 'U' : '', delta: 1 }, { x: w / 2, y, w: 55 }, { x: w * 0.1, y: y + 16 }, s.subtle)
    }
  }
  for (const [i, title] of options.entries())
    modes.append(
      el(
        'button',
        {
          type: 'button',
          onclick: () => {
            s.effects = i !== 0
            s.subtle = i === 1
            game.effects.stop()
            preview.stop()
            game.root.classList.toggle('effects-off', !s.effects)
            game.root.classList.toggle('effects-subtle', s.subtle)
            keep()
            update()
          },
        },
        title,
      ),
    )
  update()
  return el(
    'details.feedback',
    {
      ontoggle: (e) => {
        if (!e.currentTarget.open) preview.stop()
      },
    },
    el('summary', {}, 'Effects & sound', status),
    el(
      'div.mix-panel',
      {},
      el('b', {}, 'Visual effects'),
      modes,
      reduced() && el('p', {}, 'Reduced motion is on for this device. Animated effects are paused.'),
      el('label.switch', {}, toggle, el('span', {}, 'Card sounds')),
      sliders,
      el('p', {}, 'Turn alerts include prompts to act. Voice volume is separate.'),
      stage,
      el('div.sample-picker', {}, choice, btn('Preview', sample, { kind: 'main' })),
    ),
  )
}
