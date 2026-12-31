import assert from "node:assert/strict";
import { test } from "node:test";
import {
  detectSource,
  extractYouTubeId,
  parsePresetText,
  readBoxes,
} from "./utils.js";

const id = "dQw4w9WgXcQ";

test("extractYouTubeId reads watch, short, embed, live, shorts and Studio links", () => {
  for (const link of [
    `https://www.youtube.com/watch?v=${id}`,
    `https://youtu.be/${id}?t=5`,
    `https://www.youtube.com/embed/${id}`,
    `https://www.youtube.com/live/${id}`,
    `https://www.youtube.com/shorts/${id}`,
    `https://www.youtube-nocookie.com/embed/${id}`,
    `https://studio.youtube.com/video/${id}/livestreaming`,
    `https://studio.youtube.com/video/${id}/edit`,
  ]) {
    assert.equal(extractYouTubeId(link), id, link);
  }
});

test("extractYouTubeId reads a link pasted without https://", () => {
  assert.equal(extractYouTubeId(`youtube.com/watch?v=${id}`), id);
  assert.equal(extractYouTubeId(`youtu.be/${id}`), id);
});

test("extractYouTubeId leaves anything else as typed", () => {
  assert.equal(extractYouTubeId(`  ${id} `), id);
  assert.equal(
    extractYouTubeId("https://example.com/embed/not-youtube"),
    "https://example.com/embed/not-youtube",
  );
});

test("detectSource classifies pasted lines", () => {
  assert.deepEqual(detectSource(`https://youtu.be/${id}`), {
    type: "YT",
    value: id,
  });
  assert.deepEqual(detectSource("https://example.com/live.m3u8"), {
    type: "CU",
    value: "https://example.com/live.m3u8",
  });
  assert.deepEqual(detectSource("file:///C:/clip.mp4"), {
    type: "LF",
    value: "file:///C:/clip.mp4",
  });
  assert.deepEqual(
    detectSource("https://player.vdocipher.com/live?liveId=abc123"),
    {
      type: "VC",
      value: "abc123",
    },
  );
  assert.equal(detectSource("not a link"), null);
  assert.equal(detectSource("ftp://example.com/x"), null);
  assert.equal(detectSource("   "), null);
});

test("detectSource reads JW Player links only under the server set in Settings", () => {
  const link = "https://jw.example.com/Player/Index/stream-42";
  assert.deepEqual(detectSource(link, "https://jw.example.com/Player/Index"), {
    type: "JW",
    value: "stream-42",
  });
  assert.deepEqual(
    detectSource(
      `${link}?viewUnpublished=True`,
      "https://jw.example.com/Player/Index/",
    ),
    {
      type: "JW",
      value: "stream-42",
    },
  );
  assert.deepEqual(detectSource(link), { type: "CU", value: link });
});

const boxFields = (
  boxes: { name: string; type: string; value: string; muted: boolean }[],
) =>
  boxes.map(({ name, type, value, muted }) => ({ name, type, value, muted }));

test("parsePresetText reads a preset as new muted boxes", () => {
  const boxes = parsePresetText(
    JSON.stringify([
      {
        id: "saved-id",
        name: "Hall",
        type: "CU",
        value: "https://example.com/a.m3u8",
      },
      { name: "Odd", type: "XX", value: id },
    ]),
  );
  assert.deepEqual(boxFields(boxes), [
    {
      name: "Hall",
      type: "CU",
      value: "https://example.com/a.m3u8",
      muted: true,
    },
    { name: "Odd", type: "YT", value: id, muted: true },
  ]);
  assert.notEqual(boxes[0].id, "saved-id");
});

test("parsePresetText builds a wall from YouTube links, one per line, named by the words before", () => {
  const text = [
    `Morning Stream https://www.youtube.com/watch?v=${id}`,
    "",
    "just a note",
    `https://youtu.be/${id}),`,
    `youtube.com/live/${id}`,
  ].join("\r\n");
  assert.deepEqual(boxFields(parsePresetText(text)), [
    { name: "Morning Stream", type: "YT", value: id, muted: true },
    { name: "2", type: "YT", value: id, muted: true },
    { name: "3", type: "YT", value: id, muted: true },
  ]);
});

test("parsePresetText accepts a line that is only a video ID", () => {
  assert.deepEqual(boxFields(parsePresetText(id)), [
    { name: "1", type: "YT", value: id, muted: true },
  ]);
});

test("parsePresetText finds no boxes in text without a preset or YouTube links", () => {
  assert.deepEqual(parsePresetText("hello\nhttps://example.com/page"), []);
});

test("a saved wall keeps its main box, and only one", () => {
  const saved = [
    { name: "A" },
    { name: "B", main: true },
    { name: "C", main: true },
  ];
  const mainNames = (boxes: { name: string; main: boolean }[]) =>
    boxes.filter((box) => box.main).map((box) => box.name);
  assert.deepEqual(mainNames(readBoxes(saved)), ["B"]);
  assert.deepEqual(mainNames(parsePresetText(JSON.stringify(saved))), ["B"]);
});

test("readBoxes keeps saved boxes and skips entries that are not boxes", () => {
  assert.deepEqual(
    readBoxes([
      {
        id: "a",
        name: "One",
        type: "LF",
        value: "file:///C:/clip.mp4",
        muted: false,
      },
      "junk",
      null,
    ]),
    [
      {
        id: "a",
        name: "One",
        type: "LF",
        value: "file:///C:/clip.mp4",
        muted: false,
        main: false,
      },
    ],
  );
  assert.deepEqual(readBoxes({ not: "a list" }), []);
});
