import { describe, expect, it } from 'vitest';
import { ListenMeter, listenMeter } from './listen';

function play(meter: ListenMeter, from: number, seconds: number, duration: number, step = 0.25) {
	for (let t = from; t <= from + seconds + 1e-9; t += step) meter.tick(t, duration);
}

describe('ListenMeter', () => {
	it('reports once, after a minute of playback', () => {
		let reports = 0;
		const meter = new ListenMeter(() => reports++);
		play(meter, 0, 59, 600);
		expect(reports).toBe(0);
		play(meter, 59, 30, 600);
		expect(reports).toBe(1);
	});

	it('does not count a seek as listening', () => {
		let reports = 0;
		const meter = new ListenMeter(() => reports++);
		play(meter, 0, 10, 600);
		meter.tick(500, 600); // skipped ahead
		play(meter, 500, 20, 600);
		meter.tick(5, 600); // and back
		expect(reports).toBe(0);
		play(meter, 5, 31, 600);
		expect(reports).toBe(1);
	});

	it('counts content heard at double speed', () => {
		let reports = 0;
		const meter = new ListenMeter(() => reports++);
		play(meter, 0, 61, 600, 0.5);
		expect(reports).toBe(1);
	});

	it('accepts most of a file shorter than a minute', () => {
		let reports = 0;
		const meter = new ListenMeter(() => reports++);
		play(meter, 0, 20, 40);
		expect(reports).toBe(0);
		play(meter, 20, 17, 40);
		expect(reports).toBe(1);
	});

	it('waits a full minute while the length is still unknown', () => {
		let reports = 0;
		const meter = new ListenMeter(() => reports++);
		play(meter, 0, 50, Number.NaN);
		expect(reports).toBe(0);
		play(meter, 50, 11, Number.NaN);
		expect(reports).toBe(1);
	});
});

describe('listenMeter', () => {
	it('meters audio served by this site', () => {
		expect(listenMeter('/audio/abc/one.mp3')).toBeInstanceOf(ListenMeter);
	});

	it('leaves audio at another host alone: there is nowhere here to report it', () => {
		expect(listenMeter('https://media.oldhost.example/show/ep.mp3')).toBeNull();
		expect(listenMeter('//media.oldhost.example/audio/ep.mp3')).toBeNull();
	});
});
