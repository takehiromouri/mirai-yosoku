import { describe, expect, it } from 'vitest';
import { fetchFeedEntries } from '../../apps/worker/src/ingestion.js';

function responseFrom(text, contentType = 'application/xml') {
  return new Response(text, {
    status: 200,
    headers: {
      'content-type': contentType
    }
  });
}

describe('ingestion feed format parsing', () => {
  it('parses Atom feed entries', async () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" lang="ja">
  <entry>
    <title>府県天気予報（Ｒ１）</title>
    <updated>2026-02-14T13:10:39Z</updated>
    <link type="application/xml" href="https://www.data.jma.go.jp/developer/xml/data/sample.xml"/>
    <content type="text">【山形県府県天気予報】</content>
  </entry>
</feed>`;
    const items = await fetchFeedEntries(
      {
        type: 'atom',
        feedUrl: 'https://example.com/atom.xml'
      },
      {
        fetchImpl: async () => responseFrom(xml)
      }
    );
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('府県天気予報（Ｒ１）');
    expect(items[0].canonicalUrl).toBe('https://www.data.jma.go.jp/developer/xml/data/sample.xml');
  });

  it('parses RDF feed items', async () => {
    const rdf = `<?xml version="1.0" encoding="UTF-8"?>
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <item rdf:about="https://www.cao.go.jp/a.html">
    <title><![CDATA[内閣府 テスト項目]]></title>
    <link>https://www.cao.go.jp/a.html</link>
    <dc:date>2026-02-13T15:00:00+09:00</dc:date>
    <dc:subject>開催案内</dc:subject>
  </item>
</rdf:RDF>`;
    const items = await fetchFeedEntries(
      {
        type: 'rdf',
        feedUrl: 'https://example.com/news.rdf'
      },
      {
        fetchImpl: async () => responseFrom(rdf)
      }
    );
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('内閣府 テスト項目');
    expect(items[0].canonicalUrl).toBe('https://www.cao.go.jp/a.html');
  });
});
