import { describe, expect, it } from 'vitest';
import { clip, firstParagraph, notesFromHtml, plainText } from './html';

describe('notesFromHtml', () => {
	it('turns blocks into nodes and keeps inline formatting', () => {
		expect(
			notesFromHtml(`<p class="x">Hello <b>there</b>, <i>you</i>.</p>
				<h2>Links</h2><h4>More</h4>
				<blockquote><p>One</p><p>Two</p></blockquote>
				<hr/>
				<p>After</p>`)
		).toEqual([
			{ type: 'p', html: 'Hello <strong>there</strong>, <em>you</em>.' },
			{ type: 'h2', html: 'Links' },
			{ type: 'h3', html: 'More' },
			{ type: 'quote', html: 'One<br>Two' },
			{ type: 'divider' },
			{ type: 'p', html: 'After' }
		]);
	});

	it('reads lists, flattening one nested inside another', () => {
		expect(
			notesFromHtml(`<ul>
				<li class="a"><strong>00:00</strong> Welcome</li>
				<li>Parent<ul><li>Child <a href="https://example.com/x">link</a></li></ul></li>
				<li>   </li>
			</ul><ol><li>First</li><li><p>Second</p></li></ol>`)
		).toEqual([
			{ type: 'ul', items: ['<strong>00:00</strong> Welcome', 'Parent', 'Child <a href="https://example.com/x">link</a>'] },
			{ type: 'ol', items: ['First', 'Second'] }
		]);
	});

	it('keeps links that lead somewhere from any page, and only those', () => {
		const [node] = notesFromHtml(
			`<p><a href="https://example.com/a?b=1&amp;c=2" target="_blank" onclick="x()">out</a>
			<a href="#t=01:11">01:11</a> <a href="/sponsors">ours</a> <a href="javascript:alert(1)">bad</a>
			<a href="mailto:hi@example.com">mail</a></p>`
		);
		expect(node).toEqual({
			type: 'p',
			html: '<a href="https://example.com/a?b=1&amp;c=2">out</a> 01:11 ours bad <a href="mailto:hi@example.com">mail</a>'
		});
	});

	it('drops scripts, styles, images and comments, keeping the words around them', () => {
		expect(
			notesFromHtml(
				`<p>Before<script>alert("</p><p>")</script><style>p{}</style><!-- <p>hidden</p> --> <img src="x.png" onerror="y()"> <span style="color:red">after</span></p>`
			)
		).toEqual([{ type: 'p', html: 'Before after' }]);
	});

	it('treats a double line break as a new paragraph', () => {
		expect(notesFromHtml('<p>One<br>still one<br><br>Two<br /><br/><br>Three</p>')).toEqual([
			{ type: 'p', html: 'One<br>still one' },
			{ type: 'p', html: 'Two' },
			{ type: 'p', html: 'Three' }
		]);
	});

	it('closes formatting a block leaves open, and carries it into the next', () => {
		expect(notesFromHtml('<p><strong>Bold<p>still bold</strong> plain</p>')).toEqual([
			{ type: 'p', html: '<strong>Bold</strong>' },
			{ type: 'p', html: '<strong>still bold</strong> plain' }
		]);
	});

	it('escapes text that only looks like markup', () => {
		expect(notesFromHtml('<p>if a &lt; b &amp;&amp; c &gt; d, use &lt;script&gt;</p>')).toEqual([
			{ type: 'p', html: 'if a &lt; b &amp;&amp; c &gt; d, use &lt;script&gt;' }
		]);
	});

	it('reads plain text with line breaks, linking bare addresses', () => {
		expect(notesFromHtml('First line\nsecond line\n\n\nSee https://example.com/page. Tom &amp; Jerry <3')).toEqual([
			{ type: 'p', html: 'First line<br>second line' },
			{ type: 'p', html: 'See <a href="https://example.com/page">https://example.com/page</a>. Tom &amp; Jerry &lt;3' }
		]);
	});

	it('answers nothing for nothing', () => {
		expect(notesFromHtml(null)).toEqual([]);
		expect(notesFromHtml('  ')).toEqual([]);
		expect(notesFromHtml('<p> &nbsp; </p><div><br></div>')).toEqual([]);
	});
});

describe('plainText', () => {
	it('strips tags, decodes entities and keeps paragraph breaks', () => {
		expect(plainText('<p>Tom &amp; Jerry</p><p>Second&nbsp;line<br>third</p><script>x</script>')).toBe('Tom & Jerry\nSecond line\nthird');
	});
});

describe('clip', () => {
	it('leaves short text alone', () => {
		expect(clip('  Short   text. ', 40)).toBe('Short text.');
	});

	it('stops at a sentence end when one is near the limit', () => {
		expect(clip('One sentence sits right here. Another runs past the limit.', 40)).toBe('One sentence sits right here.');
		// A sentence that ends in the first half is too little to stop at.
		expect(clip('Short. Then a much longer run of words that goes past it', 40)).toBe('Short. Then a much longer run of words…');
	});

	it('otherwise stops at a word, with an ellipsis, inside the limit', () => {
		const out = clip('A single long sentence that never stops before the limit arrives at all', 40);
		expect(out).toBe('A single long sentence that never stops…');
		expect(out.length).toBeLessThanOrEqual(40);
	});
});

describe('firstParagraph', () => {
	it('finds the first paragraph with words in it', () => {
		expect(
			firstParagraph([
				{ type: 'h2', html: 'Heading' },
				{ type: 'p', html: 'The <strong>opening</strong><br>line of it.' },
				{ type: 'p', html: 'Later on, more is said.' }
			])
		).toBe('The opening line of it.');
		expect(firstParagraph([{ type: 'ul', items: ['x'] }])).toBe('');
	});

	it('passes over a label to find a sentence', () => {
		expect(
			firstParagraph([
				{ type: 'p', html: 'Show Notes' },
				{ type: 'p', html: '<strong>Sponsor - Acme</strong>' },
				{ type: 'p', html: 'Growing your career by working on what you love, one small project after another' }
			])
		).toBe('Growing your career by working on what you love, one small project after another');
		expect(firstParagraph([{ type: 'p', html: 'Sponsors.' }, { type: 'p', html: 'It ends.' }])).toBe('It ends.');
		expect(firstParagraph([{ type: 'p', html: 'Show Notes' }, { type: 'p', html: 'Sick Picks' }])).toBe('');
	});
});
