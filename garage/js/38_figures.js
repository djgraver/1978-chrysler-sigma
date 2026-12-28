/* Every figure in the game, in one place, with where it came from. Change a number here and the parts, the road test,
   Merv's hints and the manual all follow. A letter names a book in SOURCES; a question mark is a guess for a car of this
   kind, still to be checked against the right book. [lowest, highest, set it to] where a figure has a range. */
const SOURCES = {
  G: ['Gregory’s No. 116', 'Sigma GE series, 1978 to 1980. The right book for this car. Only its sample pages have been read so far'],
  M: ['Mitsubishi 4G5 engine manual', 'Workshop manual PWEE9055, for later engines of the same family'],
  T: ['TAM 4G52 data sheet', 'An engine rebuilder’s sheet for the same 2.0 litre engine'],
  E: ['Engine Tech Specs, G52B', 'Service data for the same 2.0 litre engine'],
  L: ['Mitsubishi L300 manual', 'The van with engines of this type and the same Mitsubishi electrics']
};
const FIGURES = {
  /* bolts and nuts, Nm */
  head: [95, 'M'], rockerCover: [6, 'M'], exMan: [18, 'M'], waterPump: [14, 'M'], outlet: [19, 'M'], sumpPlug: [40, 'M'], oilSwitch: [19, 'M'], sparkPlug: [25, 'T'], starter: [30, 'L'], altStrap: [14, 'L'], distributor: [12, 'L'],
  altPivot: [40, '?'], carb: [18, '?'], tempSender: [12, '?'], downpipe: [30, '?'], mount: [40, '?'], transPan: [12, '?'], tailshaft: [55, '?'], muffler: [20, '?'], masterCyl: [12, '?'], calliper: [60, '?'], ballNut: [60, '?'], ballBolt: [25, '?'], tieRod: [40, '?'], hubNut: [20, '?'], shockLow: [65, '?'], shockTop: [20, '?'], wheelNut: [75, '?'], seat: [35, '?'], belt: [40, '?'], steerWheel: [40, '?'], wiper: [14, '?'],
  /* things you set */
  timing: [[4, 7, 5], 'G'], fanBelt: [[7, 9, 8], 'G'], valveIn: [[0.12, 0.18, 0.15], 'T'], valveEx: [0.25, 'T'], plugGap: [[0.70, 0.80, 0.75], 'T'], points: [[0.45, 0.55, 0.50], '?'], handbrake: [[5, 8, 6], '?'], idle: [[700, 900, 750], 'E'],
  /* fills and pressures */
  oil: [4.4, 'E'], coolant: [6.5, 'E'], thermostat: [82, 'E'], atf: [6, '?'], radCap: [90, '?'], tyre: [180, '?'], squeeze: [1200, 'L'],
  /* ohms and volts */
  coil: [1.2, 'L'], ballast: [1.35, 'L'], lead: [22000, 'L'], charge: [14.3, 'L']
};
const FIG = {}; for (const k in FIGURES) FIG[k] = FIGURES[k][0];
const between = (r, n) => r[0].toFixed(n || 0) + ' to ' + r[1].toFixed(n || 0);
