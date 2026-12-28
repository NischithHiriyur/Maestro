// One short lesson board for each of eight fields, plus a few harder ones. The boards have no code for any subject.
// `secret` holds things the learner must not see before answering.
type Field = { input: Record<string, unknown>; secret: string[] }

const keys = Array.from({ length: 8 }, (_, i) => `<rect x="${20 + i * 65}" y="30" width="65" height="200" fill="#fff" stroke="#1f2933" stroke-width="2"/>`).join('')
const black = [0, 1, 3, 4, 5].map(i => `<rect x="${65 + i * 65}" y="30" width="40" height="120" fill="#1f2933"/>`).join('')

export const FIELDS: Record<string, Field> = {
  biology: {
    input: {
      topic: 'Ecosystems', idea: 'Who eats whom', step: 1, steps: 4, kind: 'build',
      board: {
        pieces: ['grass', 'rabbit', 'fox', 'hawk'], arrows: true, link_types: ['eaten by'],
        steps: [
          { say: 'Join the plant to the animal that eats it.', goal: { links: [{ from: 'grass', to: 'rabbit', type: 'eaten by' }] } },
          { say: 'Add something that eats the rabbit.', goal: [{ links: [{ from: 'grass', to: 'rabbit', type: 'eaten by' }, { from: 'rabbit', to: 'fox', type: 'eaten by' }] }, { links: [{ from: 'grass', to: 'rabbit', type: 'eaten by' }, { from: 'rabbit', to: 'hawk', type: 'eaten by' }] }] },
        ],
        alt: 'A food web to build',
      },
    },
    secret: [],
  },
  history: {
    input: {
      topic: 'French Revolution', idea: 'What led to what', step: 2, steps: 5, kind: 'arrange',
      board: { mode: 'order', items: ['Estates-General meets', 'Bastille stormed', 'Louis XVI executed', 'Robespierre falls'] },
    },
    secret: ['Right order', '✓', '✗'],
  },
  language: {
    input: {
      topic: 'Spanish', idea: 'Verbs for "I"', step: 1, steps: 3, kind: 'text',
      board: { mode: 'gaps', text: 'Yo [1] pan y [2] agua.', gaps: [{ answers: ['como'] }, { answers: ['bebo', 'tomo'] }], after: 'I eat bread and drink water.', after_label: 'In English' },
    },
    secret: ['como', 'bebo', 'I eat bread'],
  },
  writing: {
    input: {
      topic: 'Opening paragraphs', idea: 'Sentences that do no work', step: 1, steps: 3, kind: 'text',
      board: { mode: 'mark', pieces: ['In this essay I will talk about social media.', 'Social media is a big topic.', 'Teenagers now spend more time on phones than in class.'], targets: [1, 2], after: 'Teenagers now spend more time on phones than in class, and schools are losing.', after_label: 'A stronger opening' },
    },
    secret: ['schools are losing', '✓', '✗'],
  },
  economics: {
    input: {
      topic: 'Markets', idea: 'A price that is held down', step: 3, steps: 5, kind: 'model',
      board: {
        controls: [{ name: 'price', label: 'Price', unit: '$', min: 0, max: 10, step: 0.5, value: 3 }],
        formulas: { demand: '100 - 8*price', supply: '12*price', shortage: 'max(0, demand - supply)' },
        outputs: [{ name: 'demand', label: 'Wanted' }, { name: 'supply', label: 'Offered' }, { name: 'shortage', label: 'Shortage' }],
        plot: { x: 'price', lines: ['demand', 'supply'], label: 'Units a day' },
        checks: [{ set: { price: 5 }, expect: { demand: 60, supply: 60, shortage: 0 } }],
        alt: 'A market with one price', simplified: "Real demand isn't a straight line.",
      },
    },
    secret: ['"text":"76', '"text":"40', 'dasharray'],
  },
  statistics: {
    input: {
      topic: 'Sampling', idea: 'More data', step: 1, steps: 4, kind: 'graph',
      board: {
        x: { label: 'Sample size', min: 1, max: 100 }, y: { label: 'Standard error', min: 0, max: 10 },
        series: [{ label: 'Actual', formula: '10/sqrt(x)', checks: [[4, 5], [25, 2]] }], guess_at: [4, 25, 100], alt: 'Axes for error against sample size',
      },
    },
    secret: ['Actual'],
  },
  marks: {
    input: {
      topic: 'Averages', idea: 'The mean', kind: 'graph',
      board: {
        x: { label: 'Subject', names: ['Math', 'Science', 'English', 'History', 'Computer'] }, y: { label: 'Marks', min: 0, max: 100 },
        series: [{ label: 'Score', values: [82, 76, 90, 68, 95], given: true }], average: true, alt: 'Marks in five subjects',
      },
    },
    secret: ['82.2', 'Highest', 'dasharray'],
  },
  programming: {
    input: {
      topic: 'Python', idea: 'Lists and names', step: 2, steps: 4, kind: 'text',
      board: { mode: 'read', code: true, text: 'a = [1, 2]\nb = a\nb.append(3)\nprint(a)', after: '[1, 2, 3]', after_label: 'It prints' },
    },
    secret: ['[1, 2, 3]', 'It prints'],
  },
  music: {
    input: {
      topic: 'Chords', idea: 'Notes on the keyboard', step: 1, steps: 4, kind: 'picture',
      board: {
        svg: `<svg viewBox="0 0 560 260">${keys}${black}</svg>`, alt: 'Eight white piano keys, three of them numbered',
        labels: [{ x: 52, y: 200, answer: 'C' }, { x: 182, y: 200, answer: 'E' }, { x: 312, y: 200, answer: 'G' }].map(l => ({ ...l, answer: `note ${l.answer}` })), extra_options: ['note D', 'note F'],
      },
    },
    secret: ['✓', '✗'],
  },
}

export const HARDER: Record<string, Field> = {
  epidemic: {
    input: {
      topic: 'Epidemics', idea: 'When it peaks', kind: 'model',
      board: {
        controls: [{ name: 'b', label: 'Spread rate', min: 0.1, max: 1, step: 0.05, value: 0.5, open: true }, { name: 'g', label: 'Recovery rate', min: 0.05, max: 0.5, value: 0.1 }],
        over_time: { until: 60, unit: 'days', start: { S: '990', I: '10' }, rates: { S: '-b*S*I/1000', I: 'b*S*I/1000 - g*I' } },
        formulas: { R: '1000 - S - I' },
        outputs: [{ name: 'I', label: 'Ill now', digits: 0 }, { name: 'R', label: 'Recovered', digits: 0 }],
        plot: { x: 't', lines: ['I', 'R'], label: 'People' },
        svg: '<svg viewBox="0 0 560 120"><rect x="20" y="40" width="{{520*I/1000}}" height="40" fill="#d9480f"/><text x="20" y="30">Ill: {{I:0}}</text></svg>',
        svg_before: '<svg viewBox="0 0 560 120"><text x="20" y="60">1,000 people, 10 of them ill. Spread rate {{b:2}}</text></svg>',
        checks: [{ t: 0, expect: { I: 10, R: 0 } }, { set: { b: 0.1, g: 0.1 }, t: 1, expect: { I: 9.99, R: 0.9995 } }], alt: 'An outbreak in a town of 1,000',
      },
    },
    secret: ['"text":"10', 'dasharray'],
  },
  circuit: {
    input: {
      topic: 'Circuits', idea: 'Adding a second path', kind: 'build',
      board: {
        kit: 'circuits', grid: [3, 2], edit: false,
        start: { links: [
          { type: 'battery', from: 'A1', to: 'A2', value: 9 }, { type: 'wire', from: 'A1', to: 'B1' }, { type: 'bulb', from: 'B1', to: 'B2', value: 10 },
          { type: 'switch', from: 'B1', to: 'C1' }, { type: 'bulb', from: 'C1', to: 'C2', value: 10 }, { type: 'wire', from: 'C2', to: 'B2' }, { type: 'wire', from: 'B2', to: 'A2' },
        ] },
        checks: [{ part: 'B1', value: 0.9, unit: 'A' }, { part: 'B2', value: 0, unit: 'A' }],
        alt: 'A battery with one bulb and a second on a switch',
      },
    },
    secret: ['900 mA', 'ffc400', 'animateMotion', 'Close it'],
  },
  charging: {
    input: {
      topic: 'Circuits', idea: 'Filling a capacitor', kind: 'build',
      board: {
        kit: 'circuits', grid: [2, 2], edit: false, until: 5, watch: [{ part: 'C1', unit: 'V' }],
        start: { links: [{ type: 'battery', from: 'A1', to: 'A2', value: 10 }, { type: 'resistor', from: 'A1', to: 'B1', value: 1000 }, { type: 'capacitor', from: 'B1', to: 'B2', value: 0.001 }, { type: 'wire', from: 'B2', to: 'A2' }] },
        checks: [{ part: 'R1', value: 10, unit: 'V' }],
        alt: 'A battery, a resistor and a capacitor in a loop',
      },
    },
    secret: ['Graph of', 'animateMotion', ' mA'],
  },
}
