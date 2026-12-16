import { PINE, TINT_IDS, TINTS, YOU, WEARS, type Look, type Wear } from "./look";
import { g, line, oval, path, rect, type Node } from "./shapes";
import type { Person } from "./story";

export type Arm = "down" | "up" | "wave" | "out" | "hold" | "hip";
export type Face = "smile" | "grin" | "wow" | "sleepy" | "cheeky" | "think";

export interface Pose {
  face?: Face;
  /** Left and right as seen on screen. */
  arms?: [Arm, Arm];
  /** Where the eyes look, from -1 (left) to 1 (right). */
  look?: number;
  lookUp?: number;
  sit?: boolean;
  wear?: Wear;
  delay?: number;
}

/** Height from the feet to the top of the head, without a hat. */
export const BUDDY_H = 280;

export const colours = (p: Person, look: Look): [string, string] =>
  p.you ? YOU : TINTS[TINT_IDS[(TINT_IDS.indexOf(look.tint) + p.n) % TINT_IDS.length]];
export const wears = (p: Person, look: Look): Wear =>
  p.you ? look.youWear : p.n === 0 ? look.theyWear : CROWD[(p.n * 3 + CROWD.indexOf(look.theyWear) + CROWD.length) % CROWD.length];
const CROWD: Wear[] = WEARS.filter((w) => w !== "none" && w !== "crown");

/** How far each one sticks up above the head. */
export const HAT: Record<Wear, number> = { none: 0, headphones: 34, party: 136, nightcap: 92, beanie: 92, glasses: 0, crown: 84, flower: 34, cap: 56 };

const EYE = 34;

/** A message bubble come to life. Stands on (0, 0). */
export function buddy(p: Person, look: Look, x: number, y: number, s: number, pose: Pose = {}): Node {
  const [light, dark] = colours(p, look);
  const { face = "smile", arms = ["down", "down"], look: dx = 0, lookUp = 0, sit, delay = 0 } = pose;
  const wear = pose.wear ?? wears(p, look);
  const limb = 17;

  const legs: Node[] = sit
    ? [line("M-46 -70Q-50 -30 -72 -22M46 -70Q50 -30 72 -22", PINE, limb), path(oval(-84, -20, 20, 13), PINE), path(oval(84, -20, 20, 13), PINE)]
    : [line("M-44 -70V-12M44 -70V-12", PINE, limb), path(rect(-74, -20, 44, 20, 10), PINE), path(rect(30, -20, 44, 20, 10), PINE)];

  const arm = (kind: Arm, side: -1 | 1): Node => {
    const d = {
      down: "M0 0Q26 30 14 64",
      hip: "M0 0Q52 20 4 56",
      up: "M0 0Q42 -20 40 -84",
      wave: "M0 0Q44 -14 48 -82",
      out: "M0 0Q40 14 78 -10",
      hold: "M0 0Q50 -14 34 -60",
    }[kind];
    const end = { down: [14, 64], hip: [4, 56], up: [40, -84], wave: [48, -82], out: [78, -10], hold: [34, -60] }[kind];
    return g([g([line(d, PINE, limb), path(oval(end[0], end[1], 15), PINE)], kind === "wave" ? { anim: "wave" } : {})], { x: side * 122, y: -158, flip: side === -1 });
  };

  // Their tail points left and yours points right, like the two sides of a chat.
  const shape = "M-38 -280H38Q130 -280 130 -190V-150C130 -104 142 -76 170 -54C134 -46 104 -54 84 -68C70 -62 54 -58 38 -58H-38Q-130 -58 -130 -148V-190Q-130 -280 -38 -280Z";
  const body: Node[] = [
    path(shape, [light, dark], { span: [-280, -58] }),
    path("M-38 -280H38Q130 -280 130 -190V-182C112 -236 60 -262 0 -262S-112 -236 -130 -182V-190Q-130 -280 -38 -280Z", "#FFFFFF", { opacity: 0.35 }),
    path("M-128 -130C-100 -84 -50 -74 10 -74C40 -74 70 -78 96 -92C88 -82 88 -72 84 -68C70 -62 54 -58 38 -58H-38Q-118 -58 -128 -130Z", PINE, { opacity: 0.1 }),
  ];

  const ex = dx * 11;
  const ey = -186 - lookUp * 9;
  const round = (x0: number) => [path(oval(x0 + ex, ey, 13, face === "wow" ? 20 : 17), PINE), path(oval(x0 + ex + 5, ey - 7, 5), "#FFFFFF")];
  const eyes: Node =
    face === "grin" ? line(`M${-EYE - 15} ${ey + 4}Q${-EYE} ${ey - 18} ${-EYE + 15} ${ey + 4}M${EYE - 15} ${ey + 4}Q${EYE} ${ey - 18} ${EYE + 15} ${ey + 4}`, PINE, 9)
    : face === "sleepy" ? line(`M${-EYE - 15} ${ey}Q${-EYE} ${ey + 14} ${-EYE + 15} ${ey}M${EYE - 15} ${ey}Q${EYE} ${ey + 14} ${EYE + 15} ${ey}`, PINE, 9)
    : face === "cheeky" ? g([...round(-EYE), line(`M${EYE - 15} ${ey}Q${EYE} ${ey - 12} ${EYE + 15} ${ey}`, PINE, 9)])
    : g([g([...round(-EYE), ...round(EYE)].map((n) => shift(n, -ey)), { anim: "blink", delay: delay * 1.7 + (p.you ? 0 : 1.3) })], { y: ey });
  const mx = dx * 8;
  const mouth: Node[] =
    face === "grin" || face === "cheeky" ? [path(`M${mx - 26} -150H${mx + 26}Q${mx + 24} -116 ${mx} -116T${mx - 26} -150Z`, PINE), path(`M${mx - 14} -124Q${mx} -138 ${mx + 14} -124Q${mx + 8} -116 ${mx} -116T${mx - 14} -124Z`, "#FF8E7A")]
    : face === "wow" ? [path(oval(mx, -134, 13, 16), PINE)]
    : face === "think" ? [line(`M${mx - 12} -136Q${mx + 4} -142 ${mx + 18} -134`, PINE, 9)]
    : face === "sleepy" ? [path(oval(mx, -138, 8, 7), PINE)]
    : [line(`M${mx - 20} -146Q${mx} -124 ${mx + 20} -146`, PINE, 9)];
  const cheeks = [-76, 76].map((c) => path(oval(c + dx * 6, -152, 17, 11), "#FF6F5E", { opacity: 0.38 }));

  return g(
    [
      ...(sit ? [] : [path(oval(0, 2, 120, 13), PINE, { opacity: 0.14 })]),
      ...legs,
      g([arm(arms[0], -1), arm(arms[1], 1), g(body, { flip: !p.you }), eyes, ...cheeks, ...mouth, ...dress(wear)], { anim: "bob", delay }),
    ],
    { x, y, s },
  );
}

function shift(n: Node, dy: number): Node {
  return g([n], { y: dy });
}

function dress(wear: Wear): Node[] {
  switch (wear) {
    case "none":
      return [];
    case "headphones":
      return [line("M-128 -200C-140 -330 140 -330 128 -200", "#26453D", 18), path(rect(-154, -220, 44, 78, 22), "#FF7A5C"), path(rect(110, -220, 44, 78, 22), "#FF7A5C"), path(rect(-146, -208, 12, 50, 6), "#FFFFFF", { opacity: 0.4 })];
    case "party":
      return [g([path("M-46 0L0 -118L46 0Q0 18 -46 0Z", ["#FFCB4D", "#FF9D4D"], { span: [-118, 10] }), path("M-30 -40L22 -62L30 -42L-38 -20Z", "#FF6F5E"), path(oval(0, -120, 17), "#FFFFFF")], { x: 34, y: -272, rot: 12 })];
    case "nightcap":
      return [path("M-96 -256C-70 -370 60 -390 132 -296C150 -272 156 -252 152 -236C120 -262 110 -258 96 -256Z", ["#8FA8FF", "#5C74D6"], { span: [-370, -240] }), path(rect(-108, -276, 216, 36, 18), "#FFFFFF"), path(oval(152, -222, 21), "#FFFFFF")];
    case "beanie":
      return [path("M-106 -252C-100 -360 100 -360 106 -252Z", ["#FF8A6E", "#E85F4B"], { span: [-350, -250] }), line("M-46 -330V-268M0 -338V-268M46 -330V-268", "#FFFFFF", 7, { opacity: 0.35 }), path(rect(-116, -276, 232, 40, 20), "#FFC247"), path(oval(0, -342, 24), "#FFC247")];
    case "glasses":
      return [path(oval(-38, -186, 38), "#FFFFFF", { opacity: 0.35 }), path(oval(38, -186, 38), "#FFFFFF", { opacity: 0.35 }), line(`${oval(-38, -186, 38)}${oval(38, -186, 38)}M-76 -192L-122 -204M76 -192L122 -204`, "#26453D", 8)];
    case "crown":
      return [path("M-66 -264L-78 -342L-38 -306L0 -358L38 -306L78 -342L66 -264Q0 -246 -66 -264Z", ["#FFDD7A", "#F3AE2B"], { span: [-358, -254] }), path(oval(0, -290, 10), "#FF6F5E"), path(oval(-40, -286, 7), "#FFFFFF"), path(oval(40, -286, 7), "#FFFFFF")];
    case "flower":
      return [g([...[0, 72, 144, 216, 288].map((a) => g([path(oval(0, -24, 17, 21), "#FFFFFF")], { rot: a })), path(oval(0, 0, 14), "#FFC247")], { x: -84, y: -262 })];
    case "cap":
      return [path("M-104 -246C-104 -346 96 -352 102 -246Z", ["#5CB8E8", "#2F86BF"], { span: [-340, -246] }), path("M40 -256Q150 -262 178 -226Q100 -232 40 -232Z", "#256E9E"), path(oval(0, -322, 9), "#256E9E")];
  }
}
