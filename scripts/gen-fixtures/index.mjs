#!/usr/bin/env node

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(scriptDirectory, '..', '..');
const defaultOutputDirectory = join(projectRoot, 'fixtures', 'generated');

const TEXT_SIZES = [10_000, 100_000];
const DRAWING_SIZES = [500, 5_000];

export async function generateFixtures(outputDirectory = defaultOutputDirectory) {
  await mkdir(outputDirectory, { recursive: true });
  const files = [];

  for (const lineCount of TEXT_SIZES) {
    const document = createDocument(lineCount);
    const filename = `document-${lineCount}-lines.json`;
    await writeJson(join(outputDirectory, filename), document);
    files.push({ filename, kind: 'prosemirror', count: lineCount });
  }

  for (const shapeCount of DRAWING_SIZES) {
    const fixture = createDrawingDescriptors(shapeCount);
    const filename = `drawing-${shapeCount}-shapes.json`;
    await writeJson(join(outputDirectory, filename), fixture);
    files.push({ filename, kind: 'tldraw-descriptors', count: shapeCount });
  }

  const pages = createPages(1_000);
  await writeJson(join(outputDirectory, 'pages-1000.json'), pages);
  files.push({ filename: 'pages-1000.json', kind: 'pages', count: 1_000 });

  const manifest = {
    generatedAt: new Date().toISOString(),
    seed: 42,
    files,
    notes: [
      'Documentos são ProseMirror JSON válidos.',
      'Shapes são descritores determinísticos para Editor.createShapes; o schema final é produzido pelo tldraw.',
    ],
  };
  await writeJson(join(outputDirectory, 'manifest.json'), manifest);
  return { outputDirectory, manifest };
}

function createDocument(lineCount) {
  const content = new Array(lineCount);
  for (let index = 0; index < lineCount; index += 1) {
    content[index] = {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: `Linha ${index + 1}: uma nota sintética para medir edição incremental sem atalhos de benchmark.`,
        },
      ],
    };
  }
  return { type: 'doc', content };
}

function createDrawingDescriptors(shapeCount) {
  const random = mulberry32(42 + shapeCount);
  const shapes = new Array(shapeCount);
  for (let index = 0; index < shapeCount; index += 1) {
    const column = index % 100;
    const row = Math.floor(index / 100);
    shapes[index] = {
      id: `shape:fixture-${index}`,
      type: index % 7 === 0 ? 'draw' : 'geo',
      x: column * 130 + Math.round(random() * 18),
      y: row * 100 + Math.round(random() * 18),
      rotation: 0,
      opacity: 1,
      props:
        index % 7 === 0
          ? {
              color: 'black',
              dash: 'draw',
              size: 'm',
              segments: [
                {
                  type: 'free',
                  points: [
                    { x: 0, y: 0, z: 0.5 },
                    { x: 25, y: 16, z: 0.7 },
                    { x: 52, y: 4, z: 0.6 },
                  ],
                },
              ],
              isComplete: true,
              isClosed: false,
              isPen: true,
              scale: 1,
            }
          : {
              geo: index % 3 === 0 ? 'ellipse' : 'rectangle',
              w: 92,
              h: 58,
              color: index % 5 === 0 ? 'violet' : 'black',
              fill: index % 4 === 0 ? 'semi' : 'none',
              dash: 'draw',
              size: 'm',
              font: 'draw',
              align: 'middle',
              verticalAlign: 'middle',
              growY: 0,
              url: '',
              text: '',
              scale: 1,
            },
    };
  }
  return { schemaVersion: 1, shapeCount, shapes };
}

function createPages(count) {
  const now = 1_700_000_000_000;
  const pages = new Array(count);
  for (let index = 0; index < count; index += 1) {
    const group = Math.floor(index / 20);
    const isGroupRoot = index % 20 === 0;
    pages[index] = {
      id: `fixture-page-${index}`,
      parentId: isGroupRoot ? null : `fixture-page-${group * 20}`,
      title: isGroupRoot ? `Caderno ${group + 1}` : `Nota ${index + 1}`,
      icon: null,
      position: (index % 20) * 1_000,
      createdAt: now + index,
      updatedAt: now + index,
    };
  }
  return pages;
}

function mulberry32(seed) {
  return () => {
    let value = (seed += 0x6d2b79f5);
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

async function writeJson(path, value) {
  await writeFile(path, JSON.stringify(value), 'utf8');
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isDirectRun) {
  const outputIndex = process.argv.indexOf('--out');
  const outputDirectory =
    outputIndex >= 0 && process.argv[outputIndex + 1]
      ? process.argv[outputIndex + 1]
      : defaultOutputDirectory;
  const result = await generateFixtures(outputDirectory);
  process.stdout.write(
    `Fixtures geradas em ${result.outputDirectory}: ${result.manifest.files.length} arquivos.\n`,
  );
}
