// Les données que « Trouver et caviarder » reconnaît, avec des valeurs inventées.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/app-loader.mjs';
import { assertLinear, repeat } from './helpers/timing.mjs';
const { findSensitive, findSpacedOut, findSplit, passesLuhn, showsIban } = await import('../src/utils/sensitivePatterns.ts');

const LONG = (n, start) => {
  // Une suite de chiffres inventée, avec une clé de Luhn juste.
  const base = start + '0123456789012345678'.slice(0, n - 1 - start.length);
  return base + [...'0123456789'].find((d) => passesLuhn(base + d));
};
const seen = (text, kind, setting) => findSensitive(text, setting).filter((s) => !kind || s.kind === kind).map((s) => text.slice(s.start, s.end));
/** La valeur entière est couverte par une seule zone de ce genre, sans déborder. */
const finds = (kind, value, before = 'Voir ', after = ' merci') =>
  assert.ok(seen(before + value + after, kind).includes(value), `${kind} : ${value} → ${JSON.stringify(seen(before + value + after))}`);

test('montants : le symbole après ou avant le nombre', () => {
  for (const value of ['2 450,00 €', '2450,00 €', '1.234.567,89 €', '45 €', '12 k€', '3,5 M€', '99,90 EUR', '1 200 CHF', '£ 45.50', '$1,200.00', '30 euros']) finds('amount', value);
  assert.deepEqual(seen('Total 100€HT', 'amount'), ['100€']);
  assert.deepEqual(seen('En 2024 450,00 €', 'amount'), ['450,00 €']);
  assert.deepEqual(seen('2 euroscope', 'amount'), []);
});

test('IBAN : casse, espaces, et rien des mots qui suivent', () => {
  for (const value of ['FR76 3000 6000 0112 3456 7890 189', 'fr76 3000 6000 0112 3456 7890 189', 'FR7630006000011234567890189', 'FR76  3000  6000  0112  3456  7890  189', 'FR76   3000   6000   0112   3456   7890   189', 'FR76 30006 00001 12345678901 89', 'BE68 5390 0754 7034', 'nl91abna0417164300']) finds('banking', value, 'Compte ', ' avec le nom');
});

test('BIC : reconnu avec un indice, pas dans un titre', () => {
  finds('banking', 'ABCDFRPPXXX');
  finds('banking', 'ABCDFR2P');
  assert.deepEqual(seen('BIC : ABCDFRPP', 'banking'), ['ABCDFRPP']);
  assert.deepEqual(seen('bic : abcdfrpp', 'banking'), ['abcdfrpp']);
  assert.deepEqual(seen('ABCDFRPP', 'banking', { near: 'Code BIC' }), ['ABCDFRPP']);
  assert.deepEqual(seen('ABCDFRPP', 'banking', { bankPage: true }), ['ABCDFRPP']);
  for (const title of ['DOCUMENT', 'MONTANTS', 'INFORMATION', 'RÉCAPITULATIF']) assert.deepEqual(seen(title, undefined, { bankPage: true }), []);
});

test('BIC sans le mot BIC sur sa ligne : la ligne d’avant ou un IBAN sur la page suffit', () => {
  for (const near of ['BIC', 'Code BIC :', 'Swift']) assert.deepEqual(seen('Agence ABCDFRPP', 'banking', { near }), ['ABCDFRPP'], near);
  assert.deepEqual(seen('Agence ABCDFRPP', 'banking', { near: 'Agence du centre' }), []);
  // La page qui montre un IBAN à la clé juste parle de banque, même sans le mot.
  for (const line of ['Compte FR76 3000 6000 0112 3456 7890 189', 'CompteFR7630006000011234567890189', 'FR76\u00a0 3000  6000 0112 3456 7890 189']) assert.equal(showsIban(line), true, line);
  for (const line of ['Compte FR76 3000 6000 0112 3456 7890 188', 'Dossier AB12 3456', 'DOCUMENT', '']) assert.equal(showsIban(line), false, line);
});

test('RIB : avec ou sans espaces', () => {
  for (const value of ['30006 00001 12345678901 89', '30006000011234567890189', '30006 00001 1234567890A 89']) finds('banking', value);
});

test('cartes de 13 à 19 chiffres, avec ou sans espaces', () => {
  for (const value of ['4970 1012 3456 7890', '4970-1012-3456-7890', '4970101234567890', '3782 822463 10005', '3056 930902 5904', '4970 1012 3456 7890 123']) finds('banking', value);
  for (const n of [13, 15, 16, 17, 18, 19]) finds('banking', LONG(n, '45'));
  assert.deepEqual(seen('4970 1012 3456 7890 12/28', 'banking'), ['4970 1012 3456 7890 12']);
});

test('identifiants : SIRET, SIREN, NIR, TVA', () => {
  for (const value of ['123 456 789 00012', '12345678900012', '123.456.789.00012', '1 85 05 78 006 084 36', '185057800608436', '2 85 05 2A 006 084 36', '1 85 05 2b 006 084', '285052B00608436', 'FR 12 123 456 789', 'FR12123456789']) finds('legal_id', value);
  const siren = LONG(9, '4');
  finds('legal_id', siren);
  finds('legal_id', siren.replace(/(\d{3})(?=\d)/g, '$1 '));
  assert.deepEqual(seen('RCS Lyon 123 456 780', 'legal_id'), ['123 456 780']);
  assert.deepEqual(seen('123456780', 'legal_id', { near: 'SIREN' }), ['123456780']);
  assert.deepEqual(seen('Commande 123456780'), []);
});

test('SIRET écrit 3-3-3-3-2 : les quatorze chiffres sont pris, pas une ligne de tableau', () => {
  for (const value of ['123 456 789 000 12', '732 829 320 000 74', '732.829.320.000.74', '732-829-320-000-74']) {
    finds('legal_id', value);
    assert.deepEqual(seen(`SIRET ${value}`, 'legal_id'), [value]);
  }
  assert.deepEqual(across('SIRET 732 829 320 000', '74'), [['legal_id', '732 829 320 000', '74']]);
  assert.deepEqual(seen('123 456 789 123 45', 'legal_id', { near: 'N° SIRET' }), ['123 456 789 123 45']);
  assert.deepEqual(seen('100 200 300 400 50'), []);
});

test('noms : majuscules, particules, civilités et noms composés, en entier', () => {
  for (const value of [
    'Mme DUPONT Marie', 'M. DUPONT', 'MME DUPONT MARIE', 'Mr Dupont', 'Mr. Dupont', 'Mrs Dupont', 'Mademoiselle Dupont', 'Mme Lefevre-Durand', 'M. LEFÈVRE-DURAND Jean-Pierre',
    'M. de La Fontaine', 'M. DE LA FONTAINE Jean', 'Mme Marie de La Fontaine', 'M. du Bellay', 'M. Le Goff', 'M. LE GOFF Yann', "Mme d'Ormeval", 'M. D’Ormeval', 'Mme Van der Berg', 'M. van den Berg',
    'M. Muñoz García', 'Mme O’Brien', 'Mme He\u0301bert', 'M.\u00a0Dupont', 'Mme Lefevre\u2011Durand', 'Mme  Camille  Martin',
  ]) assert.deepEqual(seen(`Vu avec ${value}, hier`, 'person_entity'), [value]);
  for (const text of ['Madame, Monsieur,', 'Monsieur le Maire', 'Madame la Directrice', 'Le format MS Word', 'M. 12']) assert.deepEqual(seen(text, 'person_entity'), [], text);
});

test('un nom composé ou à particule coupé entre deux lignes est couvert sur les deux', () => {
  for (const [a, b, first, second] of [['Vu avec Mme Lefevre-', 'Durand hier', 'Mme Lefevre-', 'Durand'], ['Vu avec M. de', 'La Fontaine hier', 'M. de', 'La Fontaine'], ['Vu avec Mme', 'DUPONT Marie hier', 'Mme', 'DUPONT Marie']])
    assert.ok(across(a, b).some((s) => s.join() === ['person_entity', first, second].join()), `${a} ⏎ ${b} → ${JSON.stringify(across(a, b))}`);
});

/** Chaque sorte d'espace et de tiret, simple puis doublée. */
test('espaces, tirets et chiffres d’une autre forme : la valeur est trouvée à sa place d’origine', () => {
  const groups = { phone: ['06', '12', '34', '56', '78'], banking: ['4970', '1012', '3456', '7890'] };
  const gaps = ['  ', '   ', '\u00a0', '\u2002', '\u2007', '\u2009', '\u202f', '\u3000', ' \u00a0', '\u200b', ' \u200b', '\u2060', '\u2011', '\u2012', '\u2013', '\u2014', '\u2015', '\u2212', '\ufe63', '\uff0d'];
  for (const [kind, parts] of Object.entries(groups)) for (const gap of gaps) finds(kind, parts.join(gap), 'Voir\u00a0 ici  ', '  merci  bien');
  const wide = (text) => text.replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0));
  for (const [kind, value] of [['phone', '0612345678'], ['phone', '06 12 34 56 78'], ['banking', '4970 1012 3456 7890'], ['banking', 'FR76 3000 6000 0112 3456 7890 189'], ['legal_id', '73282932000074'], ['amount', '1 234,56 €'], ['email', 'lea@exemple.fr']]) {
    finds(kind, wide(value));
    finds(kind, wide(value), '  Voir  ', '  merci');
  }
  assert.deepEqual(seen('Projet  Grand   Large', 'custom', { custom: [/Grand Large/g] }), ['Grand   Large']);
});

test('une valeur aux espaces multiples coupée entre deux lignes garde ses places d’origine', () => {
  assert.deepEqual(across('Carte  4970  1012', '3456  7890  fin'), [['banking', '4970  1012', '3456  7890']]);
  assert.deepEqual(across('IBAN  FR76  3000  6000  0112', '３４５６  7890  189'), [['banking', 'FR76  3000  6000  0112', '３４５６  7890  189']]);
});

test('un montant coupé au milieu du nombre est couvert sur les deux lignes, si la place le montre', () => {
  for (const room of ['none', 'some']) assert.deepEqual(across('Total 1', '234,56 €', { room }), [['amount', '1', '234,56 €']]);
  assert.deepEqual(across('Total 1', '234,56 €', { room: 'enough' }), []);
});

test('téléphones : +33 (0), et les autres écritures', () => {
  for (const value of ['+33 (0)6 12 34 56 78', '+33(0)612345678', '0033 (0) 6 12 34 56 78', '+33 6 12 34 56 78', '06 12 34 56 78', '0612345678', '+44 20 7946 0958', '+44 (0)20 7946 0958']) finds('phone', value);
});

test('e-mails avec accents, composés ou décomposés', () => {
  for (const value of ['camille@example.com', 'hélène.dupré@exemple.fr', 'he\u0301le\u0300ne@exemple.fr', 'camille@société-exemple.fr']) finds('email', value);
  assert.deepEqual(seen('Écrire à zoé@exemple.fr.'), ['zoé@exemple.fr']);
});

test('un texte ordinaire ne donne rien', () => {
  for (const text of ['Le 12 mars 2026, page 3 sur 14', 'Article 1234 du code', 'Réf. 2026-0045', 'CHAPITRE PREMIER']) assert.deepEqual(seen(text), [], text);
});

const across = (a, b, setting) =>
  findSplit(a, b, findSensitive(a, setting), findSensitive(b, setting), setting).map((s) => [s.kind, a.slice(s.first.start, s.first.end), b.slice(s.second.start, s.second.end)]);

test('une valeur coupée sur deux lignes est couverte sur les deux', () => {
  assert.deepEqual(across('IBAN FR76 3000 6000 0112', '3456 7890 189 merci'), [['banking', 'FR76 3000 6000 0112', '3456 7890 189']]);
  assert.deepEqual(across('Écrire à camille.martin@exem', 'ple.com'), [['email', 'camille.martin@exem', 'ple.com']]);
  assert.deepEqual(across('Tél. 06 12 34', '56 78 le matin'), [['phone', '06 12 34', '56 78']]);
  assert.deepEqual(across('Carte 4970 1012 34', '56 7890'), [['banking', '4970 1012 34', '56 7890']]);
  assert.deepEqual(across('SIRET 123 456 789', '00012'), [['legal_id', '123 456 789', '00012']]);
  assert.deepEqual(across('Vu avec Monsieur', 'Dupont hier'), [['person_entity', 'Monsieur', 'Dupont']]);
  assert.deepEqual(across('Le projet Grand', 'Large avance', { custom: [/Grand Large/gi] }), [['custom', 'Grand', 'Large']]);
});

test('une valeur entière n’est pas prolongée par la ligne voisine', () => {
  assert.deepEqual(across('camille@example.com', 'Tél. 06 12 34 56 78'), []);
  assert.deepEqual(across('M. Dupont', 'Paris'), []);
  assert.deepEqual(across('Page 3', '450,00 €'), []);
  assert.deepEqual(across('FR76 3000 6000 0112 3456 7890 189', 'Merci'), []);
});

// Une valeur de chaque règle ; les numéros à clé ont une clé juste.
const VALUES = {
  email: ['lea.moulin@exemple-invente.fr', 'CONTACT@EXEMPLE.FR'],
  phone: ['06 12 34 56 78', '0612345678', '+33 6 45 89 12 37', '0033645891237', '+49 30 901820 55'],
  banking: ['FR76 3000 6000 0112 3456 7890 189', 'FR7630006000011234567890189', 'GB33BUKB20201555555555', '4974 0123 4567 8915', '4974012345678915', '30006 00001 12345678901 89', 'ABCDFRPPXXX'],
  legal_id: ['1 85 07 75 123 456 08', '185077512345608', 'FR 40 303 265 045', '412 839 565 00014', '41283956500014'],
  amount: ['2 845,50 €', '1 200 EUR', '$1,200.00'],
};
const SCRIPTS = {
  arabe: ['رقم', 'شكرا'], hébreu: ['מספר', 'תודה'], chinois: ['号码', '谢谢'], japonais: ['番号', 'です'],
  coréen: ['번호', '입니다'], cyrillique: ['номер', 'спасибо'], grec: ['αριθμός', 'ευχαριστώ'],
};

test('une valeur collée à un mot d’une autre écriture est trouvée en entier, sans ce mot', () => {
  for (const [script, [before, after]] of Object.entries(SCRIPTS)) {
    for (const [kind, values] of Object.entries(VALUES)) {
      for (const value of values) {
        for (const text of [before + value + after, `${before}${value} ${after}`, `${before} ${value}${after}`]) {
          assert.ok(seen(text, kind).includes(value), `${script}, ${kind} : ${text} → ${JSON.stringify(seen(text))}`);
        }
      }
    }
  }
});

test('un morceau d’un identifiant latin plus long n’est pas une valeur', () => {
  assert.deepEqual(seen('Réf AB12345678900012', 'legal_id'), []);
  assert.deepEqual(seen('Réf X185050600608436B', 'legal_id'), []);
  assert.deepEqual(seen('DÉABCDFR2PRÉ', 'banking'), []);
  assert.deepEqual(seen('Réf 9906123456789', 'phone'), []);
  assert.deepEqual(seen('Chauffeur 12, auteur 3'), []);
});

test('collé à un mot latin, un numéro est trouvé si sa clé est juste', () => {
  for (const [kind, value] of [['banking', 'FR7630006000011234567890189'], ['banking', 'FR76 3000 6000 0112 3456 7890 189'], ['legal_id', '185077512345608'], ['legal_id', 'FR40303265045']]) {
    finds(kind, value, 'Compte', ' merci');
    finds(kind, value, 'Compte', 'merci');
  }
});

test('un IBAN qui suit un numéro de TVA ou une référence est trouvé en entier', () => {
  const iban = 'FR76 3000 6000 0112 3456 7890 189';
  // Le second numéro de TVA, lu avec les caractères qui le suivent, a par hasard la clé d'un IBAN.
  for (const [vat, next] of [['FR40303265045', iban], ['FR25962854963', 'SA78 9487 7984 8166 3369 9840']]) assert.deepEqual(seen(`TVA ${vat} ${next}`).sort(), [vat, next].sort());
  assert.ok(seen(`Dossier AB12 ${iban}`).includes(iban));
  assert.deepEqual(seen('FR60460959048 14 rue des Tilleuls Bleus'), ['FR60460959048', '14 rue des Tilleuls Bleus']);
  assert.deepEqual(seen(`${iban} DE89 3704 0044 0532 0130 00`), [iban, 'DE89 3704 0044 0532 0130 00']);
});

test('les tirets typographiques séparent comme le tiret ordinaire', () => {
  for (const dash of ['\u2010', '\u2011', '\u2013']) {
    finds('phone', ['06', '12', '34', '56', '78'].join(dash));
    finds('banking', ['4974', '0123', '4567', '8915'].join(dash));
    finds('email', `lea@exemple${dash}invente.fr`);
  }
  // Le motif d'une personne se lit dans la ligne telle qu'elle est écrite.
  assert.deepEqual(seen('Lot A–12', 'custom', { custom: [/A–12/g] }), ['A–12']);
});

/** La seconde ligne commence là où la première s'arrête. */
const cutEverywhere = (kind, value, before = 'Voir ', after = ' merci') => {
  for (let i = 1; i < value.length; i++) {
    if (value[i] === ' ') continue;
    const [a, b] = [(before + value.slice(0, i)).trimEnd(), value.slice(i) + after];
    const found = across(a, b, { room: 'none' }).some(([k, first, second]) => k === kind && a.endsWith(first) && first.length >= value.slice(0, i).trimEnd().length && second === value.slice(i));
    assert.ok(found, `${kind} : ${a} ⏎ ${b} → ${JSON.stringify(across(a, b, { room: 'none' }))}`);
  }
};

test('un numéro coupé à n’importe quelle place est couvert sur les deux lignes', () => {
  for (const kind of ['phone', 'legal_id']) for (const value of VALUES[kind]) cutEverywhere(kind, value);
  for (const value of ['FR76 3000 6000 0112 3456 7890 189', 'FR7630006000011234567890189', '4974 0123 4567 8915']) cutEverywhere('banking', value);
});

test('une adresse e-mail coupée avant ou après le @, au point ou au tiret est proposée entière', () => {
  const whole = 'lea.moulin@exemple-invente.fr';
  for (const at of ['lea.'.length, 'lea.moulin'.length, 'lea.moulin@'.length, 'lea.moulin@exemple'.length, 'lea.moulin@exemple-'.length, 'lea.moulin@exemple-invente'.length, 'lea.moulin@exemple-invente.'.length]) {
    const [a, b] = [`Écrire à ${whole.slice(0, at)}`, `${whole.slice(at)} avant lundi`];
    const splits = findSplit(a, b, findSensitive(a), findSensitive(b), { room: 'none' });
    assert.ok(splits.some((s) => s.kind === 'email' && s.text === whole && s.first.start === 9), `${a} ⏎ ${b} → ${JSON.stringify(splits)}`);
  }
});

test('la fin de la ligne d’avant n’est pas prise pour le début d’une adresse', () => {
  for (const line of ['Écrire à', 'E-mail :', 'www.exemple.fr', 'exemple.fr', 'Tél. 06 12 34 56 78', '75011 Paris', 'SOCIÉTÉ EXEMPLE S.A.R.L.', 'Mme Agathe Montclar', 'Jean-Pierre', '1.', 'Merci.', 'paul@exemple.fr']) {
    assert.deepEqual(across(line, 'camille@exemple.fr', { room: 'some' }).filter(([kind]) => kind === 'email'), [], line);
  }
});

test('des lettres espacées une à une : un numéro doit avoir sa clé', () => {
  const read = (text) => findSpacedOut(text).map((s) => text.slice(s.start, s.end));
  for (const value of ['0612345678', '4974012345678915', 'FR7630006000011234567890189', '41283956500014', 'lea.moulin@exemple.fr']) assert.deepEqual(read(value), [value]);
  // Des colonnes de chiffres isolés : notes, cases, numéros de colonne.
  for (const row of ['0123456789', '123456789', '0100210300', '123456789101112', '1111111111111']) assert.deepEqual(read(row), [], row);
});

test('le temps de recherche suit la longueur de la ligne', () => {
  for (const piece of ['a.', '0 ', '000 ', '1.', 'a', '0', 'a@b.', 'FR76 ', 'FR12 345 678 901 ', 'ab12cd34 ', '€1 ', '12 rue de ', 'M. Jean-', 'M. DE LA ', 'M. de la ', 'M. de ', 'M. A', 'Mme Aa-', 'Mme Aa ', '000  ', '\u200b0', '　', '中', 'م1 ']) {
    assertLinear(`ligne de « ${piece} »`, (n) => repeat(piece, n), (line) => findSensitive(line), { size: 32 * 1024 });
    assertLinear(`coupure de « ${piece} »`, (n) => repeat(piece, n), (line) => findSplit(line, line, [], []), { size: 16 * 1024 });
  }
});

test('deux données collées sont trouvées toutes les deux, jusqu’au bout', () => {
  const iban = 'SA03 8000 0000 6080 1016 7519';
  for (const [text, expected] of [
    [`${iban} 4974 0123 4567 8915`, [iban, '4974 0123 4567 8915']],
    [`${iban}4974 0123 4567 8915`, [iban, '4974 0123 4567 8915']],
    [`FR7630006000011234567890189$1,200.00`, ['FR7630006000011234567890189', '$1,200.00']],
    ['$1,200.00$350.00', ['$1,200.00', '$350.00']],
    ['49701012345678900033645891237', ['0033645891237']],
  ]) assert.deepEqual(seen(text).sort(), expected.sort(), text);
  // Le milieu appartient à l'une ou à l'autre des deux adresses.
  assert.deepEqual(seen('zo7@exemple.orglea.moulin@exemple.fr'), ['zo7@exemple.orglea.moulin@exemple.fr']);
});
