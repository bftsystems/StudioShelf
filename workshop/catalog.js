const catalog = [
    ['forge', 'Forge Studio', 1, 'Design a fitted part from measurements and export a printable solid.', 'box'],
    ['room', 'Roomwright', 2, 'Arrange furniture in a measured floor plan and explore it in 3D.', 'armchair'],
    ['measure', 'MeasureMate', 2, 'Lay out equal gaps, mark drill points and plan cuts with kerf.', 'ruler'],
    [
      'formcast',
      'Formcast',
      1,
      'Reconstruct a solid from photos and compare the mesh to each view.',
      'scan-line',
      'formcast',
    ],
    ['prep', 'Print Prep', 1, 'Check, orient, repair, hollow and split a mesh for your printer.', 'printer'],
    ['trace', 'TraceForge', 1, 'Calibrate a photo and turn the outline into a part or fitted insert.', 'scan'],
    [
      'cabinet',
      'CabinetCraft',
      2,
      'Design shelving and cabinets with a measured cut list and sheet layout.',
      'panels-top-left',
    ],
    [
      'blueprint',
      'Blueprint Studio',
      2,
      'Trace a measured sketch and print dimensioned plans or drill guides.',
      'drafting-compass',
    ],
    ['light', 'LightLab', 3, 'Plan strip lighting, power demand and low-voltage cable runs.', 'lightbulb'],
    ['cost', 'PrintCost', 1, 'Quote a print from filament, machine time, labor and overhead.', 'calculator'],
    ['boxfit', 'BoxFit', 2, 'Compare packing orientations and lay out mixed items in a box.', 'package-open'],
    ['shelf', 'ShelfSense', 2, 'Read book spines from a photo and build a searchable catalog.', 'library'],
    ['line', 'LineForge', 4, 'Connect isolated artwork with bridges for one-piece wall prints.', 'pen-tool'],
    ['relief', 'Relief Studio', 4, 'Sculpt a photograph into a raised or recessed height map.', 'mountain'],
    [
      'shadow',
      'ShadowBox Studio',
      4,
      'Separate a scene into framed layers for a backlit shadow box.',
      'layers',
    ],
    [
      'pattern',
      'PatternSmith',
      4,
      'Make honeycomb, Voronoi and geometric screens for cutting or printing.',
      'hexagon',
    ],
    ['terrain', 'Terrain Studio', 1, 'Make a topographic print from map coordinates or a height map.', 'map'],
    ['mold', 'MoldMaker', 1, 'Subtract a master from a keyed two-part mold or an open tray.', 'combine'],
    [
      'circuit',
      'CircuitBench',
      3,
      'Check resistor values, LED circuits, dividers and DC power.',
      'circuit-board',
    ],
    [
      'litho',
      'Cylindrical Lithophane Studio',
      4,
      'Wrap an image around a cylinder and export a backlit shade.',
      'cylinder',
      'cylindrical-lithophane',
    ],
    [
      'lantern',
      'Story Lantern Studio',
      4,
      'Project words and images through a printable story shade.',
      'lamp',
      'story-lantern',
    ],
    ['vocal', 'Vocal Studio', 5, 'Watch live pitch, measure a comfortable range and track a held note.', 'mic'],
    ['rhythm', 'Rhythm Studio', 5, 'Build a groove, practice subdivisions and check your tap timing.', 'drum'],
    [
      'partwright',
      'Partwright',
      5,
      'Transcribe a recording into sheet music, tabs or a cajon chart.',
      'music',
      'partwright',
    ],
  ],
  groups = ['All tools', '3D printing', 'Home & DIY', 'Electronics', 'Art & light', 'Music']
const mark =
  '<svg viewBox="0 0 32 32" width="33" height="33"><rect width="32" height="32" rx="8" fill="#27493e"/><path d="M9 23V11m6 12V7m6 16V13" stroke="#fff7de" stroke-width="4"/></svg>'
const ic = (n, k = 18) =>
  '<svg aria-hidden="true" width="' +
  k +
  '" height="' +
  k +
  '" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><use href="#icon-' +
  n +
  '"/></svg>'
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
