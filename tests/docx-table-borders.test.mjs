import test from 'node:test';
import assert from 'node:assert/strict';
import { docxTableBorders } from '../src/utils/docxTableBorders.ts';

const styles = `<w:styles>
<w:style w:type="table" w:styleId="TableNormal"><w:tblPr><w:tblCellMar><w:left w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
<w:style w:type="table" w:styleId="TableGrid"><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4"/><w:insideH w:val="single" w:sz="4"/></w:tblBorders></w:tblPr></w:style>
<w:style w:type="table" w:styleId="MyGrid"><w:basedOn w:val="TableGrid"/></w:style>
<w:style w:type="table" w:styleId="Plain"><w:tblPr><w:tblBorders><w:top w:val="nil"/><w:left w:val="none"/></w:tblBorders></w:tblPr><w:tblStylePr w:type="firstRow"><w:tblPr><w:tblBorders><w:bottom w:val="single"/></w:tblBorders></w:tblPr></w:tblStylePr></w:style>
</w:styles>`;

const tbl = (props, cells = '<w:tc><w:p/></w:tc>') => `<w:tbl><w:tblPr>${props}</w:tblPr><w:tr>${cells}</w:tr></w:tbl>`;

test('a table style with borders, directly or through basedOn', () => {
  const doc = `<w:body>${tbl('<w:tblStyle w:val="TableGrid"/>')}${tbl('<w:tblStyle w:val="MyGrid"/>')}</w:body>`;
  assert.deepEqual(docxTableBorders(doc, styles), [true, true]);
});

test('no border: no style, a style with hidden sides, or only a first-row rule', () => {
  const doc = `<w:body>${tbl('')}${tbl('<w:tblStyle w:val="Plain"/>')}${tbl('<w:tblStyle w:val="TableNormal"/>')}</w:body>`;
  assert.deepEqual(docxTableBorders(doc, styles), [false, false, false]);
});

test('borders written on the table or on a cell', () => {
  const doc = `<w:body>${tbl('<w:tblBorders><w:left w:val="single"/></w:tblBorders>')}${tbl(
    '',
    '<w:tc><w:tcPr><w:tcBorders><w:bottom w:val="double"/></w:tcBorders></w:tcPr><w:p/></w:tc>'
  )}</w:body>`;
  assert.deepEqual(docxTableBorders(doc, null), [true, true]);
});

test('nested tables are listed in document order, each with its own flags', () => {
  const inner = tbl('<w:tblStyle w:val="TableGrid"/>');
  const doc = `<w:body>${tbl('', `<w:tc>${inner}<w:p/></w:tc>`)}${tbl('')}</w:body>`;
  assert.deepEqual(docxTableBorders(doc, styles), [false, true, false]);
});
