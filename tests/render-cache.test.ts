import assert from "node:assert/strict";
import test from "node:test";
import { Container, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { BashCallText } from "../src/bash-display.ts";
import { WrappedPreviewText } from "../src/wrapped-preview.ts";

function stripAnsi(value: string): string {
	return value.replace(/\x1b\[[0-9;]*m/g, "");
}

test("WrappedPreviewText wraps only when width changes and reuses Text cache", () => {
	let wrapCalls = 0;
	const wrapText = (text: string, width: number): readonly string[] => {
		wrapCalls += 1;
		return wrapTextWithAnsi(text, width);
	};
	const component = new WrappedPreviewText({
		bodyLines: ["x".repeat(2000)],
		tail: "\ntail",
		rowLimit: 4,
		expanded: false,
		formatOmitted: (text) => text,
		wrapText,
	});

	const first = component.render(80);
	assert.equal(wrapCalls, 1);
	const second = component.render(80);
	assert.equal(wrapCalls, 1);
	assert.equal(second, first, "repeat render at the same width must hit the Text cache");
	component.render(80);
	component.render(80);
	assert.equal(wrapCalls, 1);
	assert.match(stripAnsi(first.join("\n")), /more wrapped row/);

	component.render(40);
	assert.equal(wrapCalls, 2);
	component.render(40);
	assert.equal(wrapCalls, 2);
});

test("BashCallText caches capped render by inputs and width without mutating Text state", () => {
	let wrapCalls = 0;
	const wrapText = (text: string, width: number): readonly string[] => {
		wrapCalls += 1;
		return wrapTextWithAnsi(text, width);
	};
	const label = (hidden: number): string => `… +${hidden} lines`;
	const command = Array.from({ length: 12 }, (_, index) => `echo line-${index}`).join("\n");
	const component = new BashCallText("", 0, undefined, wrapText);
	component.setCappedText(command, 3, label);

	const first = component.render(80);
	assert.equal(wrapCalls, 1);
	const rendered = stripAnsi(first.join("\n"));
	assert.match(rendered, /echo line-0/);
	assert.match(rendered, /… \+9 lines/);

	const second = component.render(80);
	assert.equal(wrapCalls, 1);
	assert.equal(second, first, "repeat render must reuse cached lines");
	component.setCappedText(command, 3, (hidden) => `… +${hidden} lines`);
	component.render(80);
	assert.equal(wrapCalls, 1, "equivalent overflow label must keep the cache");

	component.setCappedText(command, 3, (hidden) => `... +${hidden}`);
	component.render(80);
	assert.equal(wrapCalls, 2, "changed overflow label invalidates cache");

	component.setCappedText(`${command}\necho extra`, 3, label);
	component.render(80);
	assert.equal(wrapCalls, 3, "changed text invalidates cache");
	component.render(80);
	assert.equal(wrapCalls, 3);

	component.setCappedText(command, 0, label);
	const expanded = component.render(80);
	assert.equal(wrapCalls, 3, "expanded render bypasses wrap cache");
	assert.match(stripAnsi(expanded.join("\n")), /echo line-11/);
});

test("lag scenario: 850 bash calls and previews render in under 10ms per steady frame", () => {
	const container = new Container();
	for (let index = 0; index < 850; index += 1) {
		const command = `echo ${index}\necho second line\necho third line\necho fourth line`;
		const callText = new BashCallText("", 0);
		callText.setCappedText(`$ ${command}`, 3, (hidden) => `… +${hidden} lines`);
		container.addChild(callText);
		const previewLines = Array.from(
			{ length: 10 },
			(_, lineIndex) => `line ${lineIndex}: ${"lorem ipsum dolor sit amet ".repeat(6)}`,
		);
		container.addChild(
			new WrappedPreviewText({
				bodyLines: previewLines,
				tail: "",
				rowLimit: 10,
				expanded: false,
				formatOmitted: (text) => text,
			}),
		);
	}
	container.render(120);
	const start = performance.now();
	for (let frame = 0; frame < 5; frame += 1) {
		container.render(120);
	}
	const perFrame = (performance.now() - start) / 5;
	assert.ok(perFrame < 10, `steady frame took ${perFrame.toFixed(2)} ms`);
});
