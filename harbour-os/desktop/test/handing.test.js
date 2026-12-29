// What an app hands out: names and folders.
import test from 'node:test';
import assert from 'node:assert/strict';

const { plainName, freeName, folderOf, createHanding } = await import('../handing.js');

test('a name is only a name', () => {
  assert.equal(plainName('a/../../etc/passwd'), 'passwd');
  assert.equal(plainName('..'), 'download');
  assert.equal(plainName(''), 'download');
  assert.equal(plainName('bakery.zip'), 'bakery.zip');
});
test('a name that is there gets a number', () => {
  assert.equal(freeName('a.zip', new Set()), 'a.zip');
  assert.equal(freeName('a.zip', new Set(['a.zip', 'a 2.zip'])), 'a 3.zip');
  assert.equal(freeName('.env', new Set(['.env'])), '.env 2');
});
test('only folders in the home folder', () => {
  assert.equal(folderOf('/home/me/Downloads'), '/home/me/Downloads');
  assert.equal(folderOf('~/a/b/'), '/home/me/a/b');
  assert.equal(folderOf('shop'), '/home/me/shop');
  assert.equal(folderOf('/etc'), null);
  assert.equal(folderOf('/home/me/../other'), null);
  assert.equal(folderOf(''), null);
});

test('whoever listens hears where a file was kept, or that it wasn’t wanted', async () => {
  const said = [], heard = [];
  let to = '/home/me/shop';
  const d = {
    os: {
      records: { get: (kind) => (kind === 'windows' ? { shows: { program: 'p1' } } : kind === 'programs' ? { app: 'canon' } : { name: 'Canon', hands_out: to }), log() {} },
      permissions: { hide: (text) => text },
      runtime: { files: { list: async () => [], write: async () => {} } },
    },
    notices: { notice: (one) => said.push(one) }, title: () => 'Canon', act() {},
  };
  const handing = createHanding(d);
  const hand = async () => {
    const news = { window: 'w1', name: 'a.zip', blob: new Blob(['x']) };
    handing.heard(news);
    news.went = (path) => heard.push(path); // as when Controls hears of it after Desktop
    await new Promise((done) => setTimeout(done, 20));
  };
  await hand();
  to = 'ask';
  await hand();
  said.at(-1).dismissed();
  await new Promise((done) => setTimeout(done, 0));
  assert.deepEqual(heard, ['/home/me/shop/a.zip', null]);
});
