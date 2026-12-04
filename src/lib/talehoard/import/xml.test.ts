import { describe, expect, it } from 'vitest';
import { child, children, childText, decodeEntities, parseXml } from './xml';

describe('decodeEntities', () => {
	it('decodes the XML five, numbers, and the HTML names feeds lean on', () => {
		expect(decodeEntities('Tom &amp; Jerry &lt;3 &#8217;s &#x2014; caf&eacute;&nbsp;&hellip;')).toBe('Tom & Jerry <3 ’s — café …');
	});

	it('leaves a name it does not know, and a bare ampersand, as typed', () => {
		expect(decodeEntities('R&D &bogus; &')).toBe('R&D &bogus; &');
	});

	it('drops references to characters XML does not allow', () => {
		expect(decodeEntities('a&#0;b&#x1;c&#99999999;d')).toBe('abcd');
	});
});

describe('parseXml', () => {
	it('reads elements, attributes, text and CDATA', () => {
		const root = parseXml(`<?xml version="1.0"?>
			<rss version="2.0"><channel>
				<title>Tom &amp; Jerry</title>
				<description><![CDATA[<p>Kept <b>as is</b> & not decoded</p>]]></description>
				<enclosure url="https://example.com/a.mp3?x=1&amp;y=2" length='42' type="audio/mpeg"/>
			</channel></rss>`);
		const channel = child(root, 'channel');
		expect(root?.name).toBe('rss');
		expect(root?.attrs.version).toBe('2.0');
		expect(childText(channel, 'title')).toBe('Tom & Jerry');
		expect(childText(channel, 'description')).toBe('<p>Kept <b>as is</b> & not decoded</p>');
		expect(child(channel, 'enclosure')?.attrs).toEqual({ url: 'https://example.com/a.mp3?x=1&y=2', length: '42', type: 'audio/mpeg' });
	});

	it('gives known namespaces their usual prefix, whatever the feed calls them', () => {
		const root = parseXml(`<rss xmlns:it="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:pc="https://podcastindex.org/namespace/1.0"
			xmlns:c="http://purl.org/rss/1.0/modules/content/" xmlns:other="https://example.com/ns">
			<channel><it:author>Maya</it:author><pc:locked>yes</pc:locked><c:encoded>x</c:encoded><other:thing>y</other:thing></channel></rss>`);
		const channel = child(root, 'channel');
		expect(channel?.children.map((c) => c.name)).toEqual(['itunes:author', 'podcast:locked', 'content:encoded', 'other:thing']);
	});

	it('skips comments, declarations and a byte order mark', () => {
		const root = parseXml('﻿<?xml version="1.0"?><!DOCTYPE rss><!-- <item>not real</item> --><rss><channel><item/></channel></rss>');
		expect(children(child(root, 'channel'), 'item')).toHaveLength(1);
	});

	it('keeps going through markup that is not well formed', () => {
		const root = parseXml(`<rss><channel>
			<title>Unclosed
			<item><title>One</title></stray></item>
			<item><title>a < b and "quotes > here" in text</title>
			<item><title attr="has > inside">Three</title></item>
		</channel></rss>`);
		const titles: string[] = [];
		const walk = (el: NonNullable<typeof root>) => {
			if (el.name === 'item') titles.push(childText(el, 'title') ?? '');
			el.children.forEach(walk);
		};
		if (root) walk(root);
		expect(titles).toEqual(['One', 'a < b and "quotes > here" in text', 'Three']);
	});

	it('survives an unterminated CDATA section or tag', () => {
		expect(parseXml('<rss><channel><title><![CDATA[never closed')?.name).toBe('rss');
		expect(parseXml('<rss><channel><title')?.name).toBe('rss');
	});

	it('answers null for text with no element in it', () => {
		expect(parseXml('')).toBeNull();
		expect(parseXml('just words')).toBeNull();
	});
});
