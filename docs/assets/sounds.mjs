/**
 * Tactile WebAudio micro-sounds, distilled from PawKit (ui.dogxi.me).
 * Zero audio files. Quiet (off) by default until the user enables sound.
 */

const STORAGE_KEY = "rb-sound";
let enabled = false;
try {
	enabled = localStorage.getItem(STORAGE_KEY) === "1";
} catch {}

let ctx = null;

export function isSoundEnabled() {
	return enabled;
}

export function setSoundEnabled(next) {
	enabled = Boolean(next);
	try {
		localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0");
	} catch {}
	if (enabled) playSound("toggleOn");
}

function tone(ac, { freq, to, start = 0, dur = 0.06, type = "sine", gain = 0.1 }) {
	const t = ac.currentTime + start;
	const osc = ac.createOscillator();
	const g = ac.createGain();
	osc.type = type;
	osc.frequency.setValueAtTime(freq, t);
	if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
	g.gain.setValueAtTime(0, t);
	g.gain.linearRampToValueAtTime(gain, t + 0.004);
	g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
	osc.connect(g).connect(ac.destination);
	osc.start(t);
	osc.stop(t + dur + 0.02);
}

const recipes = {
	tick: (ac) => tone(ac, { freq: 1800, dur: 0.016, type: "square", gain: 0.025 }),
	pop: (ac) => tone(ac, { freq: 420, to: 860, dur: 0.065, gain: 0.12 }),
	toggleOn: (ac) => {
		tone(ac, { freq: 660, dur: 0.05, gain: 0.07 });
		tone(ac, { freq: 990, start: 0.042, dur: 0.055, gain: 0.07 });
	},
	toggleOff: (ac) => {
		tone(ac, { freq: 990, dur: 0.05, gain: 0.06 });
		tone(ac, { freq: 660, start: 0.042, dur: 0.055, gain: 0.06 });
	},
	success: (ac) => {
		[523.25, 659.25, 783.99].forEach((freq, i) => {
			tone(ac, { freq, start: i * 0.055, dur: 0.11, type: "triangle", gain: 0.08 });
		});
	},
	notify: (ac) => {
		tone(ac, { freq: 587.33, dur: 0.07, type: "sine", gain: 0.07 });
		tone(ac, { freq: 880, start: 0.06, dur: 0.09, type: "sine", gain: 0.07 });
	},
};

export function playSound(name) {
	if (!enabled || typeof window === "undefined") return;
	const fn = recipes[name];
	if (!fn) return;
	try {
		const AudioCtx = window.AudioContext || window.webkitAudioContext;
		if (!AudioCtx) return;
		ctx ??= new AudioCtx();
		if (ctx.state === "suspended") ctx.resume();
		fn(ctx);
	} catch {}
}
