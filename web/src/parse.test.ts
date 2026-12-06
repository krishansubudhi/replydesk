import assert from 'node:assert/strict';
import { splitReviews } from './parse.ts';

// empty input
assert.deepEqual(splitReviews(''), []);
assert.deepEqual(splitReviews('   \n\n  \n'), []);

// two plain reviews
const plain = splitReviews('Great food and friendly staff.\n\n  Waited 40 minutes for a table.  \n');
assert.equal(plain.length, 2);
assert.deepEqual(plain[0], { text: 'Great food and friendly staff.' });
assert.deepEqual(plain[1], { text: 'Waited 40 minutes for a table.' });

// Google-style copied block
const google = splitReviews(
  [
    'Dan K',
    'Local Guide · 23 reviews · 4 photos',
    '★★★★★ a week ago',
    'NEW',
    'Best haircut I have had in years. Maria is amazing!',
    '',
    'Priya S',
    '3 reviews',
    '★★☆☆☆',
    '2 months ago',
    'The plumber was late and left a mess.',
    '',
    'Sam',
    'Rated 4.0 out of 5',
    'Solid service, fair price.',
    '',
    '4/5',
    'Nice place.',
  ].join('\n'),
);
assert.equal(google.length, 4);
assert.deepEqual(google[0], { author: 'Dan K', stars: 5, text: 'Best haircut I have had in years. Maria is amazing!' });
assert.deepEqual(google[1], { author: 'Priya S', stars: 2, text: 'The plumber was late and left a mess.' });
assert.deepEqual(google[2], { author: 'Sam', stars: 4, text: 'Solid service, fair price.' });
assert.deepEqual(google[3], { stars: 4, text: 'Nice place.' });

// "5 stars" form
assert.deepEqual(splitReviews('Ann\n5 stars\nLovely.')[0], { author: 'Ann', stars: 5, text: 'Lovely.' });

// more than 10 capped
const many = Array.from({ length: 14 }, (_, i) => `Review number ${i + 1}.`).join('\n\n');
const capped = splitReviews(many);
assert.equal(capped.length, 10);
assert.equal(capped[9].text, 'Review number 10.');

console.log('parse tests OK');
