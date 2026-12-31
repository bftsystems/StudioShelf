// The picture you see before you add your own: a lake in the mountains, drawn from scratch.
function makeDemoImage() {
  const canvas = document.createElement('canvas');
  const width = canvas.width = 1248;
  const height = canvas.height = 410;
  const context = canvas.getContext('2d');
  const shore = 264;
  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = (n, low = 0, high = 1) => Math.min(high, Math.max(low, n));
  const smooth = (a, b, n) => {
    const t = clamp((n - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const hash = (x, y) => {
    let bits = Math.imul(x + 107, 0x45d9f3b) ^ Math.imul(y + 43, 0x27d4eb2d);
    bits = Math.imul(bits ^ (bits >>> 16), 0x45d9f3b);
    return ((bits ^ (bits >>> 16)) >>> 0) / 4294967295;
  };
  const noise = (x, y) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = x - i;
    const v = y - j;
    const sx = u * u * (3 - 2 * u);
    const sy = v * v * (3 - 2 * v);
    return mix(mix(hash(i, j), hash(i + 1, j), sx), mix(hash(i, j + 1), hash(i + 1, j + 1), sx), sy);
  };
  const profile = (points, position) => {
    let i = 2;
    while (i < points.length - 2 && points[i] < position) i += 2;
    return mix(points[i - 1], points[i + 1], (position - points[i - 2]) / (points[i] - points[i - 2]));
  };
  const ridges = [
    {
      peaks: [0, 205, .05, 192, .085, 197, .13, 146, .159, 154, .182, 136, .218, 165, .25, 152, .287, 186, .34, 172, .40, 198, .46, 190, .52, 201, .59, 190, .62, 163, .655, 174, .71, 143, .73, 154, .78, 145, .835, 185, .89, 176, .93, 190, .96, 181, 1, 205],
      base: 171, fog: 205, rough: 15, snow: .06, seed: 15
    },
    {
      peaks: [0, 227, .06, 220, .093, 199, .13, 207, .175, 186, .22, 200, .251, 173, .273, 182, .307, 148, .33, 165, .358, 133, .388, 145, .415, 98, .435, 114, .471, 57, .485, 72, .51, 94, .531, 128, .55, 118, .595, 163, .619, 154, .65, 178, .672, 163, .708, 185, .743, 164, .767, 167, .801, 145, .825, 171, .861, 166, .917, 216, .953, 224, 1, 227],
      base: 100, fog: 138, rough: 36, snow: .80, seed: 27
    },
    {
      peaks: [0, 220, .04, 211, .078, 220, .115, 204, .141, 214, .18, 177, .20, 180, .221, 172, .252, 196, .277, 202, .302, 221, .345, 225, .375, 246, .40, 249, .445, 261, .485, 262, .53, 260, .56, 252, .59, 256, .623, 243, .66, 241, .686, 222, .705, 225, .734, 207, .752, 213, .78, 188, .815, 191, .84, 179, .889, 210, .916, 215, .94, 204, .972, 215, 1, 220],
      base: 61, fog: 111, rough: 27, snow: 0, seed: 59
    }
  ];
  for (const ridge of ridges) {
    ridge.points = Array.from({ length: width + 1 }, (_, x) => {
      const seam = Math.min(1, Math.min(x, width - x) / 25);
      return profile(ridge.peaks, x / width) + seam * (
        (noise(x / 11, ridge.seed) - .5) * 13 +
        (noise(x / 3, ridge.seed + 1) - .5) * 4
      );
    });
  }

  const pixels = context.createImageData(width, height);
  const put = (x, y, luminance) => {
    const i = 4 * (y * width + x);
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = luminance;
    pixels.data[i + 3] = 255;
  };
  const sunX = 686;
  const sunY = 97;
  for (let y = 0; y < shore; y++) {
    for (let x = 0; x < width; x++) {
      const grain = hash(x, y);
      const sunDistance = Math.hypot(x - sunX, y - sunY);
      const cloud = noise(x / 140 + y / 230, y / 13) + .32 * noise(x / 55, y / 7);
      let light = 183 + 52 * (y / shore) + 22 * Math.exp(-sunDistance / 135);
      light += 19 * smooth(.54, 1.03, cloud) - 20 * smooth(.55, 1.05, 1.15 - cloud);
      light = mix(light, 255, 1 - smooth(32, 34, sunDistance));

      for (const ridge of ridges) {
        const top = ridge.points[x];
        if (y < top || top >= shore) continue;
        const position = (y - top) / (shore - top);
        const slope = (ridge.points[Math.min(x + 6, width)] - ridge.points[Math.max(0, x - 6)]) / 12;
        const cross = x + y * (.28 + .18 * noise(x / 88, ridge.seed));
        const cut = noise(cross / 17, y / 52 + ridge.seed);
        const small = noise((x + y * .45) / 5.2, y / 10 + ridge.seed);
        const facets = clamp((slope * .3 + .5) * .54 + cut * .46);
        const relief = (facets - .45) * 1.55 + (small - .5) * .58;
        let rock = mix(ridge.base, ridge.fog, smooth(.12, 1.06, position)) + ridge.rough * relief;
        if (ridge.snow > 0) {
          const snowline = 128 + cut * 55 + small * 15;
          const snow = (1 - smooth(snowline - 18, snowline + 6, y)) * smooth(.27, .58, facets);
          const snowLight = 172 + 53 * facets + 9 * (small - .5);
          rock = mix(rock, snowLight, ridge.snow * snow);
        }
        light = mix(light, rock, smooth(0, 1.5, y - top));
      }
      put(x, y, light + (grain - .5) * 7);
    }
  }

  // Distort the mirrored shoreline with short horizontal ripples.
  for (let y = shore; y < height; y++) {
    const depth = (y - shore) / (height - shore);
    for (let x = 0; x < width; x++) {
      const wave = noise(x / (34 + depth * 32), y / 2.1);
      const riffle = Math.sin(y * 2.04 + noise(x / 40, y / 4) * 4);
      const dx = Math.round((wave - .5) * (3 + 15 * depth) + riffle * depth * 5);
      const reflectedX = (x + dx + width) % width;
      const reflectedY = Math.floor(clamp(shore - 1 - (y - shore) * 1.03 + (wave - .5) * 3, 0, shore - 1));
      const reflection = pixels.data[4 * (reflectedY * width + reflectedX)];
      const glint = smooth(.67, .96, wave) * (9 + 21 * depth);
      const water = mix(125, 94, depth) + (riffle + hash(x, y) - .5) * (1.5 + 3 * depth);
      put(x, y, mix(water, reflection, .68 - .25 * depth) + glint);
    }
  }
  context.putImageData(pixels, 0, 0);

  const gray = (n) => {
    const value = Math.round(n);
    return 'rgb(' + value + ',' + value + ',' + value + ')';
  };

  const tree = (x, base, size, color, seed) => {
    const top = base - size;
    const lean = (hash(seed, 51) - .5) * size * .16;
    const spread = size * (.16 + hash(seed, 39) * .10);
    context.fillStyle = gray(color);
    context.beginPath();
    context.moveTo(x + lean, top);
    for (let branch = 1; branch <= 7; branch++) {
      const fraction = branch / 8;
      const stem = x + lean * (1 - fraction);
      const branchWidth = spread * fraction * (.65 + hash(seed, branch) * .58);
      context.lineTo(stem + branchWidth, top + size * (fraction + .09));
      context.lineTo(stem + branchWidth * .44, top + size * (fraction + .078));
    }
    context.lineTo(x + size * .016, base);
    context.lineTo(x - size * .018, base);
    for (let branch = 7; branch >= 1; branch--) {
      const fraction = branch / 8;
      const stem = x + lean * (1 - fraction);
      const branchWidth = spread * fraction * (.67 + hash(seed + 9, branch) * .53);
      context.lineTo(stem - branchWidth * .37, top + size * (fraction + .072));
      context.lineTo(stem - branchWidth, top + size * (fraction + .10));
    }
    context.closePath();
    context.fill();
  };

  // Thin, low-contrast forest at the far edge of the water.
  for (let i = 0; i < 360; i++) {
    const x = i * width / 360 + hash(i, 8) * 4;
    const cluster = noise(x / 53, 4);
    const land = 1 - smooth(.05, .54, Math.max(0, (ridges[2].points[Math.min(width, Math.floor(x))] - 244) / 23));
    const size = (3 + hash(i, 1) * 12) * (.45 + cluster * .7) * (.12 + .88 * land);
    tree(x, shore + 1.8 * cluster, size, 87 + 53 * (1 - land) + 14 * hash(i, 40), i);
  }

  const bank = [0, 319, .035, 322, .08, 315, .11, 323, .145, 331, .19, 344, .22, 358, .245, 376, .28, 397, .31, 409, .36, 430, .64, 430, .72, 410, .76, 391, .81, 369, .84, 360, .877, 341, .91, 340, .947, 332, .985, 322, 1, 319];
  const bankHeight = (x) => profile(bank, x / width) + (noise(x / 13, 9) - .5) * 6;

  context.beginPath();
  context.moveTo(0, height);
  for (let x = 0; x <= width; x += 3) context.lineTo(x, bankHeight(x));
  context.lineTo(width, height);
  context.closePath();
  const bankFill = context.createLinearGradient(0, 314, 0, height);
  bankFill.addColorStop(0, '#393939');
  bankFill.addColorStop(1, '#171717');
  context.fillStyle = bankFill;
  context.fill();

  for (let i = 0; i < 1800; i++) {
    const x = hash(i, 60) * width;
    const y = bankHeight(x) + 1 + hash(i, 61) * (height - bankHeight(x));
    if (y < bankHeight(x)) continue;
    context.fillStyle = gray(32 + hash(i, 63) * 43);
    context.fillRect(x, y, .5 + hash(i, 67) * 5, .5 + hash(i, 69) * 1.2);
  }
  for (let i = 0; i < 150; i++) {
    const x = hash(i, 81) * width;
    const y = bankHeight(x);
    if (y > height) continue;
    const heightAtEdge = 11 + 39 * (1 - smooth(320, 410, y));
    const size = 4 + Math.pow(hash(i, 84), 2.3) * heightAtEdge;
    tree(x, y + 3 + hash(i, 88) * 6, size, 28 + 49 * hash(i, 85), i + 400);
  }
  for (const [x, size, color] of [[13, 93, 28], [43, 65, 30], [76, 113, 24], [127, 67, 31], [158, 47, 32], [216, 62, 29], [256, 43, 32], [925, 48, 31], [975, 70, 29], [1013, 46, 27], [1050, 68, 29], [1098, 108, 25], [1138, 63, 27], [1173, 84, 29]]) {
    tree(x, bankHeight(x) + 9, size, color, x);
  }

  return canvas;
}
