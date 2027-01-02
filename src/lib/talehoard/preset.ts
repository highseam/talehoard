/**
 * The podcast content model, as a highseam plugin.
 *
 * A highseam plugin is a config transform, so this adds collections, a global
 * and embed providers to whatever config it is given. Routes (feed, audio,
 * pages) are not something a plugin can add; those live under src/routes.
 */
import { SUPPORT_LABEL_MAX, supportUrl } from './support';
import type {
	AccessFn,
	BlockConfig,
	CMSConfig,
	CollectionConfig,
	EmbedProviderConfig,
	Field,
	GlobalConfig
} from 'highseam/core/types.js';
import { DEFAULT_THEME, parseHex, SCHEMES, THEMES } from './themes';
import { parseTime, validZone } from './time';
import { chaptersFromText } from './chapters';
import { siteOrigin } from './url';
import { buttonHref, isReservedSlug } from './pages';

export interface PodcastOptions {
	/** Slug of the image upload collection used for artwork and photos. */
	media?: string;
	/** Upload limit for audio files, in bytes. Request bodies are capped at 100 MB on Cloudflare's Free and Pro plans. */
	maxAudioBytes?: number;
}

const isLoggedIn: AccessFn = ({ req }) => Boolean(req.user);

export const PLATFORMS = [
	{ label: 'Apple Podcasts', value: 'apple' },
	{ label: 'Spotify', value: 'spotify' },
	{ label: 'YouTube', value: 'youtube' },
	{ label: 'Pocket Casts', value: 'pocketcasts' },
	{ label: 'Overcast', value: 'overcast' },
	{ label: 'Amazon Music', value: 'amazon' },
	{ label: 'Castro', value: 'castro' },
	{ label: 'RSS feed', value: 'rss' },
	{ label: 'Other', value: 'other' }
];

export function platformLabel(value: string): string {
	return PLATFORMS.find((p) => p.value === value)?.label ?? value;
}

/** Apple Podcasts top-level categories. */
export const CATEGORIES = [
	'Arts',
	'Business',
	'Comedy',
	'Education',
	'Fiction',
	'Government',
	'History',
	'Health & Fitness',
	'Kids & Family',
	'Leisure',
	'Music',
	'News',
	'Religion & Spirituality',
	'Science',
	'Society & Culture',
	'Sports',
	'Technology',
	'True Crime',
	'TV & Film'
];

/** Spotify and Apple Podcasts embeds, added to highseam's built-in YouTube and Vimeo. */
export const EMBED_PROVIDERS: EmbedProviderConfig[] = [
	{
		name: 'spotify',
		hosts: ['open.spotify.com'],
		// /episode/<id> or /show/<id>; the embed player lives at /embed/<type>/<id>.
		extractId: (url) => {
			const match = /^\/(?:embed\/)?(episode|show)\/([A-Za-z0-9]{10,40})/.exec(url.pathname);
			return match ? `${match[1]}/${match[2]}` : null;
		}
	},
	{
		name: 'apple-podcasts',
		hosts: ['podcasts.apple.com'],
		// /<country>/podcast/<slug>/id<show>?i=<episode>; the embed host mirrors the path.
		extractId: (url) => {
			if (!/\/podcast\/[^/]+\/id\d+/.test(url.pathname)) return null;
			const episode = url.searchParams.get('i');
			return `${url.pathname.replace(/^\//, '')}${episode && /^\d+$/.test(episode) ? `?i=${episode}` : ''}`;
		}
	}
];

export function slugify(input: string): string {
	return input
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/['’]/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 96);
}

/** Validators return true or the message the editor sees beside the field. Empty values are left to `required`. */
type Check = (value: unknown) => true | string;
const empty = (value: unknown) => value === null || value === undefined || value === '';
const isUrl: Check = (value) => empty(value) || /^https?:\/\/\S+$/i.test(String(value)) || 'Use a full web address starting with https://';
const isSupportUrl: Check = (value) =>
	empty(value) || supportUrl(value) !== null || 'Use a full web address starting with https://';
const isSupportLabel: Check = (value) =>
	empty(value) || String(value).trim().length <= SUPPORT_LABEL_MAX || `Keep this under ${SUPPORT_LABEL_MAX} characters. Podcast apps cut anything longer.`;
const isSlug: Check = (value) =>
	empty(value) || /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(value)) || 'Use lowercase letters, numbers and hyphens, like the-crowd';
const isPageSlug: Check = (value) =>
	!empty(value) && isReservedSlug(String(value)) ? `The site uses /${value} itself. Choose another address, like our-${value}` : isSlug(value);
const isButtonUrl: Check = (value) =>
	empty(value) || buttonHref(value) !== null || 'Use a full web address, an email link like mailto:hello@example.com, or a page here like /about';
const isSiteAddress: Check = (value) => empty(value) || siteOrigin(value) !== null || 'Use the address on its own, like https://podcast.example.com';
const isZone: Check = (value) => empty(value) || validZone(String(value).trim()) || 'Use a time zone name like Australia/Melbourne or Europe/London';
const isTime: Check = (value) => empty(value) || parseTime(String(value)) !== null || 'Use a time like 12:30 or 1:02:03';
const isChapterList: Check = (value) => {
	if (empty(value)) return true;
	const { bad } = chaptersFromText(String(value));
	return bad.length === 0 || `Line ${bad[0]} does not start with a time. Write each chapter like "12:30 The hemlock".`;
};
const isHex: Check = (value) => empty(value) || parseHex(value) !== null || 'Use a hex colour like #d9100a';
const isLanguage: Check = (value) =>
	empty(value) || /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(String(value)) || 'Use a language code like en or en-AU';

const linkFields: Field[] = [
	{ name: 'platform', type: 'select', required: true, options: PLATFORMS },
	{ name: 'url', type: 'text', required: true, validate: isUrl, admin: { placeholder: 'https://' } }
];

function audioCollection(options: PodcastOptions): CollectionConfig {
	return {
		slug: 'audio',
		labels: { singular: 'Audio file', plural: 'Audio' },
		upload: {
			mimeTypes: ['audio/'],
			maxFileSize: options.maxAudioBytes ?? 95 * 1024 * 1024
		},
		admin: {
			useAsTitle: 'filename',
			defaultColumns: ['filename', 'duration', 'filesize'],
			description: 'Episode audio files. Upload here, at any size, or straight from an episode for smaller ones.'
		},
		access: { read: () => true, create: isLoggedIn, update: isLoggedIn, delete: isLoggedIn },
		fields: [
			{
				name: 'duration',
				type: 'number',
				admin: { readOnly: true, description: 'Seconds. Read from the file the first time it is needed.' }
			},
			{
				name: 'audioStart',
				type: 'number',
				admin: { hidden: true, readOnly: true, description: 'Bytes before the first audio frame. Used to count downloads.' }
			}
		]
	};
}

/** Where an episode's transcript is shown on the site. */
export const TRANSCRIPT_LAYOUTS = [
	{ value: 'below', label: 'Under the show notes' },
	{ value: 'tabs', label: 'In a tab beside the show notes' },
	{ value: 'page', label: 'On a page of its own' }
] as const;
export type TranscriptLayout = (typeof TRANSCRIPT_LAYOUTS)[number]['value'];

function peopleCollection(media: string): CollectionConfig {
	return {
		slug: 'people',
		labels: { singular: 'Person', plural: 'People' },
		admin: {
			useAsTitle: 'name',
			defaultColumns: ['photo', 'name', 'role'],
			description: 'Hosts, guests, or the characters in a story. Each gets a page on the site listing the episodes they are on. Real people are credited in the feed too.'
		},
		access: { read: () => true, create: isLoggedIn, update: isLoggedIn, delete: isLoggedIn },
		hooks: {
			beforeValidate: [
				({ data }) => {
					if (data && !data.slug && typeof data.name === 'string') data.slug = slugify(data.name);
					return data;
				}
			]
		},
		fields: [
			{ name: 'name', type: 'text', required: true },
			{ name: 'slug', type: 'text', unique: true, validate: isSlug, admin: { description: 'Filled from the name when left empty' } },
			{ name: 'role', type: 'text', admin: { placeholder: 'Host, producer, guest…', description: 'Shown under the name wherever this person is credited.' } },
			{
				name: 'bio',
				type: 'textarea',
				admin: { description: 'A few sentences. Shown on their page and, for a host, on the home page.' }
			},
			{
				name: 'links',
				label: 'Where to find them',
				type: 'array',
				fields: [
					{ name: 'label', type: 'text', required: true, admin: { placeholder: 'Website, Bluesky, Instagram…' } },
					{ name: 'url', label: 'Address', type: 'text', required: true, validate: isUrl, admin: { placeholder: 'https://' } }
				],
				admin: { description: 'Shown on their page.' }
			},
			{
				name: 'fictional',
				label: 'A character, not a real person',
				type: 'checkbox',
				defaultValue: false,
				admin: {
					position: 'sidebar',
					description: 'For audio drama. They keep their page and their place on episodes, and podcast apps are not told they were a real guest.'
				}
			},
			{
				name: 'photo',
				type: 'upload',
				relationTo: media,
				admin: { position: 'sidebar', description: 'Square works best. Shown round, small on episodes and larger on their own page.' }
			}
		]
	};
}

function episodesCollection(media: string): CollectionConfig {
	return {
		slug: 'episodes',
		labels: { singular: 'Episode', plural: 'Episodes' },
		versions: { drafts: true, schedulePublish: true },
		admin: {
			useAsTitle: 'title',
			defaultColumns: ['title', 'number', 'publishedAt', '_status'],
			groupsAs: 'tabs',
			description: 'Drafts stay private until published. A release date still to come holds an episode back until that day begins: its page, audio, pictures and place in the feed all wait. To see it in place before then, use Preview in the menu.',
			filters: ['source', 'episodeType'],
			// The preview pane beside the form: the real episode page, showing the draft.
			preview: { url: (doc, token) => `/preview/episodes/${doc.id}?token=${encodeURIComponent(token)}` }
		},
		access: {
			read: ({ req }) => (req.user ? true : { _status: { equals: 'published' } }),
			create: isLoggedIn,
			update: isLoggedIn,
			delete: isLoggedIn
		},
		hooks: {
			beforeValidate: [
				({ data, operation }) => {
					if (!data) return data;
					if (!data.slug && typeof data.title === 'string') data.slug = slugify(data.title);
					// The GUID identifies the episode to podcast apps forever; set once, never changed.
					if (operation === 'create' && !data.guid) data.guid = crypto.randomUUID();
					if (operation === 'create' && !data.publishedAt) data.publishedAt = new Date().toISOString();
					return data;
				}
			]
		},
		fields: [
			{ name: 'title', type: 'text', required: true },
			{
				name: 'slug',
				type: 'text',
				unique: true,
				validate: isSlug,
				admin: { description: 'The end of the episode\'s web address. Filled from the title when left empty.' }
			},
			{
				name: 'excerpt',
				type: 'textarea',
				maxLength: 400,
				admin: { description: 'One or two sentences. Shown on cards, in the feed and in search results.' }
			},
			{ name: 'notes', label: 'Show notes', type: 'richText', uploads: media },

			{
				name: 'audio',
				type: 'upload',
				relationTo: 'audio',
				admin: {
					group: 'Media',
					description:
						'MP3 or M4A. An episode needs this (or an audio address, under Hosted elsewhere) to appear in the feed. For a big file (over about 90 MB), upload it under Audio first, then choose it here.'
				}
			},
			{
				name: 'source',
				type: 'select',
				defaultValue: 'hosted',
				options: [
					{ label: 'Hosted: our audio, in our feed', value: 'hosted' },
					{ label: "External: an appearance on someone else's show", value: 'external' }
				],
				admin: { group: 'Hosted elsewhere' }
			},
			{
				name: 'audioUrl',
				label: 'Audio address',
				type: 'text',
				validate: isUrl,
				admin: {
					group: 'Hosted elsewhere',
					placeholder: 'https://',
					description:
						'For audio kept at another host, as on an imported episode. Used when no file is chosen above. Plays of it are counted by that host, not here.'
				}
			},
			{
				name: 'audioDuration',
				label: 'Length of that audio',
				type: 'number',
				admin: { group: 'Hosted elsewhere', description: 'In seconds. Only needed with an audio address.' }
			},
			// Stated by the feed an episode was imported from; the feed here repeats them.
			{ name: 'audioBytes', type: 'number', admin: { hidden: true } },
			{ name: 'audioType', type: 'text', admin: { hidden: true } },
			{
				name: 'embed',
				type: 'embed',
				admin: {
					group: 'Hosted elsewhere',
					description: 'A YouTube, Vimeo, Spotify or Apple Podcasts link. Shown as a click-to-load player.'
				}
			},
			{ name: 'cover', type: 'upload', relationTo: media, admin: { group: 'Media', description: 'Falls back to the show artwork' } },
			{
				name: 'coverUrl',
				label: 'Cover address',
				type: 'text',
				validate: isUrl,
				admin: { group: 'Hosted elsewhere', placeholder: 'https://', description: 'A cover kept at another host. Used when no cover is chosen above.' }
			},
			{ name: 'listenLinks', label: 'Listen links', type: 'array', fields: linkFields, admin: { group: 'Media' } },

			{
				name: 'chaptersText',
				label: 'Chapters, as a list',
				type: 'textarea',
				validate: isChapterList,
				admin: {
					group: 'Chapters & transcript',
					placeholder: '0:00 Cold open\n12:30 The hemlock\n41:05 What the rooster was for',
					description: 'The quick way: one chapter per line, the time and then the title. Used when no chapters are added one by one below.'
				}
			},
			{
				name: 'chapters',
				label: 'Chapters, one by one',
				type: 'array',
				admin: {
					group: 'Chapters & transcript',
					description: 'Give chapters a picture and the episode becomes a storybook: the picture changes as it plays. One without keeps the picture before it. A row with a time and a picture but no title changes the picture part-way through a chapter.'
				},
				fields: [
					{ name: 'start', type: 'text', required: true, validate: isTime, admin: { placeholder: '12:30' } },
					{ name: 'title', type: 'text', admin: { placeholder: 'Leave empty to change only the picture' } },
					{ name: 'url', type: 'text', validate: isUrl, admin: { placeholder: 'Optional link' } },
					{
						name: 'image',
						label: 'Picture (optional, square)',
						type: 'upload',
						relationTo: media
					}
				]
			},
			{
				name: 'transcript',
				type: 'textarea',
				admin: {
					group: 'Chapters & transcript',
					description: 'One line per turn, like "[0:12] Maya: Define everyone I know." Times and names are optional, and a time may sit on its own line above the words. A pasted WebVTT or SRT file works too. To have one written from the recording, use “Draft from audio” at the top of this page.'
				}
			},

			{
				name: 'hosts',
				type: 'relationship',
				relationTo: 'people',
				hasMany: true,
				admin: { group: 'People & topics', description: "Leave empty for the show's regular hosts, set in Show settings. Fill in only when this episode's are different." }
			},
			{ name: 'guests', type: 'relationship', relationTo: 'people', hasMany: true, admin: { group: 'People & topics' } },
			{ name: 'topics', type: 'json', admin: { editor: 'tags', group: 'People & topics' } },

			{ name: 'seoTitle', label: 'Search title', type: 'text', admin: { group: 'Search' } },
			{ name: 'seoDescription', label: 'Search description', type: 'textarea', admin: { group: 'Search' } },

			{
				name: 'publishedAt',
				label: 'Release date',
				type: 'date',
				admin: { position: 'sidebar', description: "The day it comes out, in the show's time zone. A day still to come holds it back until then." }
			},
			{
				name: 'teaser',
				label: 'Announce it before it is out',
				type: 'checkbox',
				defaultValue: false,
				admin: {
					position: 'sidebar',
					description:
						'For a published episode with a release date to come. Shows its title, excerpt and date, marked as coming soon. The audio, pictures, notes, transcript and cast stay locked until then. Left off, nobody can tell it exists.'
				}
			},
			{ name: 'number', label: 'Episode number', type: 'number', admin: { position: 'sidebar' } },
			{ name: 'season', type: 'number', admin: { position: 'sidebar' } },
			{
				name: 'episodeType',
				label: 'Type',
				type: 'select',
				defaultValue: 'full',
				options: [
					{ label: 'Full', value: 'full' },
					{ label: 'Trailer', value: 'trailer' },
					{ label: 'Bonus', value: 'bonus' }
				],
				admin: { position: 'sidebar' }
			},
			{
				name: 'after',
				label: 'Best after',
				type: 'relationship',
				relationTo: 'episodes',
				admin: { position: 'sidebar', description: 'For a bonus episode in a show told in order: the episode to have heard first. It is pointed at from there, and playing it leads back to the story.' }
			},
			{ name: 'explicit', type: 'checkbox', admin: { position: 'sidebar' } },
			{
				name: 'guid',
				label: 'GUID',
				type: 'text',
				admin: { position: 'sidebar', readOnly: true, description: 'Identifies this episode to podcast apps. Never changes.' }
			}
		]
	};
}

/** What can be placed in a page between its paragraphs. */
const PAGE_BLOCKS: BlockConfig[] = [
	{
		slug: 'episode',
		labels: { singular: 'Play an episode', plural: 'Episodes' },
		fields: [
			{ name: 'episode', label: 'Episode (leave empty to use the choice below)', type: 'relationship', relationTo: 'episodes' },
			{
				name: 'otherwise',
				label: 'When none is chosen',
				type: 'select',
				required: true,
				defaultValue: 'latest',
				options: [
					{ label: 'The latest episode, whatever it is', value: 'latest' },
					{ label: 'The first episode, for new listeners', value: 'first' }
				]
			}
		]
	},
	{
		slug: 'people',
		labels: { singular: 'People', plural: 'People' },
		fields: [
			{ name: 'people', label: 'People, in order (leave empty to use the choice below)', type: 'relationship', relationTo: 'people', hasMany: true },
			{
				name: 'otherwise',
				label: 'When none are chosen',
				type: 'select',
				required: true,
				defaultValue: 'hosts',
				options: [
					{ label: 'The show\u2019s hosts', value: 'hosts' },
					{ label: 'Everyone under People', value: 'everyone' }
				]
			},
			{ name: 'bios', label: 'Show what is written about them', type: 'checkbox', defaultValue: true }
		]
	},
	{
		slug: 'button',
		labels: { singular: 'Button', plural: 'Buttons' },
		fields: [
			{ name: 'label', label: 'Words on it', type: 'text', required: true, admin: { placeholder: 'Write to us' } },
			{ name: 'url', label: 'Where it goes', type: 'text', required: true, validate: isButtonUrl, admin: { placeholder: 'https://, mailto: or /about' } }
		]
	}
];

function pagesCollection(media: string): CollectionConfig {
	return {
		slug: 'pages',
		labels: { singular: 'Page', plural: 'Pages' },
		versions: { drafts: true, schedulePublish: true },
		admin: {
			useAsTitle: 'title',
			defaultColumns: ['title', 'slug', 'inMenu', '_status'],
			groupsAs: 'tabs',
			description: 'Optional. About, the cast, how to get in touch: anything that is not an episode.',
			preview: { url: (doc, token) => `/preview/pages/${doc.id}?token=${encodeURIComponent(token)}` }
		},
		access: {
			read: ({ req }) => (req.user ? true : { _status: { equals: 'published' } }),
			create: isLoggedIn,
			update: isLoggedIn,
			delete: isLoggedIn
		},
		hooks: {
			beforeValidate: [
				({ data }) => {
					if (data && !data.slug && typeof data.title === 'string') data.slug = slugify(data.title);
					return data;
				}
			]
		},
		fields: [
			{ name: 'title', type: 'text', required: true },
			{
				name: 'body',
				label: 'Page',
				type: 'richText',
				uploads: media,
				embeds: true,
				blocks: PAGE_BLOCKS,
				admin: { description: 'Write as you would in a document. Type / on an empty line to add a picture, a video, an episode, people or a button.' }
			},
			{
				name: 'intro',
				label: 'Opening line',
				type: 'textarea',
				maxLength: 300,
				admin: { description: 'Optional. Larger, under the title. Search results use it too.' }
			},
			{
				name: 'inMenu',
				label: 'Show in the menu',
				type: 'checkbox',
				defaultValue: true,
				admin: { position: 'sidebar', description: 'Once it is published. Untick for a page you only link to.' }
			},
			{ name: 'menuLabel', label: 'Name in the menu', type: 'text', maxLength: 30, admin: { position: 'sidebar', description: 'Only if the title is too long for it.' } },
			{ name: 'menuOrder', label: 'Place in the menu', type: 'number', admin: { position: 'sidebar', description: '1 comes first. Pages without a number follow, by name.' } },
			{
				name: 'slug',
				label: 'Address',
				type: 'text',
				unique: true,
				validate: isPageSlug,
				admin: { position: 'sidebar', description: 'The end of its web address. Filled from the title when left empty.' }
			},
			{ name: 'image', type: 'upload', relationTo: media, admin: { position: 'sidebar', description: 'Optional. Across the top of the page, and shown when it is shared.' } },
			{ name: 'seoTitle', label: 'Search title', type: 'text', admin: { group: 'Search' } },
			{ name: 'seoDescription', label: 'Search description', type: 'textarea', admin: { group: 'Search' } }
		]
	};
}

function showGlobal(media: string): GlobalConfig {
	return {
		slug: 'show',
		label: 'Show settings',
		access: { read: () => true, update: isLoggedIn },
		fields: [
			{ name: 'title', type: 'text', required: true, defaultValue: 'My podcast' },
			{ name: 'description', type: 'textarea', admin: { description: 'What the show is about. Shown in podcast apps.' } },
			{
				name: 'siteAddress',
				label: 'Site address',
				type: 'text',
				validate: isSiteAddress,
				admin: {
					placeholder: 'https://podcast.example.com',
					description:
						"Leave empty and the site works wherever it is reached. Once the show has its own domain (added in Cloudflare), put it here: visitors and podcast apps arriving at any other address are sent to this one, and the feed gives it as the show's home. The admin stays reachable at every address."
				}
			},
			{ name: 'author', type: 'text', admin: { description: 'Who makes it, as listeners should see it' } },
			{
				name: 'artwork',
				type: 'upload',
				relationTo: media,
				admin: { description: 'Square, 1400 to 3000 pixels. Apple Podcasts requires it.' }
			},
			{
				name: 'artworkUrl',
				label: 'Artwork address',
				type: 'text',
				validate: isUrl,
				admin: { placeholder: 'https://', description: 'Artwork kept at another host. Used when none is chosen above.' }
			},
			{ name: 'category', type: 'select', options: CATEGORIES.map((c) => ({ label: c, value: c })), admin: { group: 'Directory listing' } },
			{
				name: 'subcategory',
				type: 'text',
				admin: { group: 'Directory listing', description: "Optional. Must be one of Apple's subcategories for the category above." }
			},
			{ name: 'language', type: 'text', defaultValue: 'en', validate: isLanguage, admin: { group: 'Directory listing', description: 'Language code, like en or en-AU' } },
			{
				name: 'timeZone',
				label: 'Time zone',
				type: 'text',
				validate: isZone,
				admin: {
					group: 'Directory listing',
					placeholder: 'Australia/Melbourne',
					description: "Decides which day a release date means and the dates shown on the site. Taken from your browser the first time you opened the admin; change it if the show keeps another zone's time."
				}
			},
			{ name: 'explicit', type: 'checkbox', admin: { group: 'Directory listing' } },
			{ name: 'ownerName', label: 'Owner name', type: 'text', admin: { group: 'Directory listing' } },
			{
				name: 'ownerEmail',
				label: 'Owner email',
				type: 'email',
				admin: { group: 'Directory listing', description: 'Published in the feed. Apple and Spotify use it to verify you own the show.' }
			},
			{ name: 'copyright', type: 'text', admin: { group: 'Directory listing' } },
			{
				name: 'hidden',
				label: 'Keep this site out of search',
				type: 'checkbox',
				admin: {
					group: 'Directory listing',
					description:
						'For a site that is live but not ready. Asks search engines not to list any page, and podcast directories not to list the feed. It does not stop anyone who has the address, and a directory that already lists the show may take a while to drop it.'
				}
			},
			{
				name: 'locked',
				label: 'Lock the feed',
				type: 'checkbox',
				admin: {
					group: 'Moving and importing',
					description:
						'Asks other podcast hosts not to import this show from its feed (podcast:locked). It guards against someone copying the show into their own account. Turn it off before you move the show elsewhere.'
				}
			},
			{
				name: 'moved',
				label: 'Tell apps the show has moved here',
				type: 'checkbox',
				admin: {
					group: 'Moving and importing',
					description:
						'For a show that used to live at another host. Adds this feed\'s address to the feed as its new home (itunes:new-feed-url), beside the redirect set at the old host. Apple asks for both to stay for at least four weeks.'
				}
			},
			{
				name: 'podcastGuid',
				label: 'Show ID',
				type: 'text',
				admin: {
					group: 'Moving and importing',
					readOnly: true,
					description: 'Nothing to type here: an import fills it in. The show\'s permanent ID across hosts (podcast:guid), repeated in the feed. Never changes.'
				}
			},
			{
				name: 'follows',
				label: 'This site follows the feed below',
				type: 'checkbox',
				defaultValue: false,
				admin: {
					group: 'Moving and importing',
					description:
						'For a show that stays at its host. Episodes are published there and appear here by themselves; Subscribe buttons on this site point at the host\'s feed, and this site\'s own feed address sends people there. Turn it off when the show moves here.'
				}
			},
			{
				name: 'importedFrom',
				label: 'Imported from',
				type: 'text',
				admin: {
					group: 'Moving and importing',
					readOnly: true,
					description: 'Nothing to type here: an import fills it in. The feed this show was last brought in from; import again from there to pick up new episodes.'
				}
			},
			{
				name: 'hosts',
				label: 'Hosts',
				type: 'relationship',
				relationTo: 'people',
				hasMany: true,
				admin: { description: 'The regular voices of the show, introduced on the home page. Add them under People first.' }
			},
			{
				name: 'order',
				label: 'How the show is told',
				type: 'select',
				defaultValue: 'newest',
				options: [
					{ label: 'Newest first: any episode can be the first', value: 'newest' },
					{ label: 'A story, in order: start at the beginning', value: 'story' }
				],
				admin: {
					group: 'Seasons',
					description:
						'A story gets a tab for each season, oldest episode first, with one place to start for newcomers and another for the latest. Podcast apps are told to start new listeners at episode one. Give each episode a season and a number.'
				}
			},
			{
				name: 'seasons',
				label: 'About each season',
				type: 'array',
				admin: { group: 'Seasons', description: 'Optional. Tabs appear by themselves from the episodes. Add a season here to give it a name, a few words or a picture.' },
				fields: [
					{ name: 'number', type: 'number', required: true },
					{ name: 'name', type: 'text', admin: { placeholder: 'The Road Out' } },
					{ name: 'intro', label: 'A few words', type: 'textarea' },
					{ name: 'picture', type: 'upload', relationTo: media }
				]
			},
			{
				name: 'bonusLabel',
				label: 'What to call bonus episodes',
				type: 'text',
				maxLength: 24,
				admin: { group: 'Seasons', placeholder: 'Bonus', description: 'The name on their tab, for a show told in order. An episode is a bonus when its Type says so.' }
			},
			{
				name: 'transcriptLayout',
				label: 'Where transcripts go',
				type: 'select',
				defaultValue: 'below',
				options: TRANSCRIPT_LAYOUTS.map((l) => ({ label: l.label, value: l.value })),
				admin: {
					group: 'Look',
					description:
						'Under the notes suits short episodes. Tabs keep a long transcript out of the way until asked for. A page of its own suits long episodes and gives the transcript its own address.'
				}
			},
			{
				name: 'theme',
				type: 'select',
				defaultValue: DEFAULT_THEME,
				options: THEMES.map((t) => ({ label: t.label, value: t.value })),
				admin: { group: 'Look' }
			},
			{
				name: 'colorScheme',
				label: 'Light or dark',
				type: 'select',
				defaultValue: 'auto',
				options: SCHEMES.map((s) => ({ label: s.label, value: s.value })),
				admin: { group: 'Look' }
			},
			{
				name: 'accentColor',
				label: 'Accent colour',
				type: 'text',
				validate: isHex,
				admin: {
					group: 'Look',
					placeholder: '#d9100a',
					description: 'Optional. One hex colour, usually taken from your artwork. Used for play buttons and progress. Leave empty for the theme\'s own.'
				}
			},
			{ name: 'links', label: 'Subscribe links', type: 'array', fields: linkFields, admin: { group: 'Subscribe & stats' } },
			{
				name: 'support',
				label: 'Support links',
				type: 'array',
				admin: {
					group: 'Support',
					description:
						'Where listeners can back the show: Patreon, Ko-fi, Open Collective, your own members page, anywhere with a web address. The first one becomes the Support button on your site. All of them go in the feed, where some podcast apps show a support button. Leave the button text empty and it names the place, like “Support on Patreon”.'
				},
				fields: [
					{ name: 'url', label: 'Web address', type: 'text', required: true, validate: isSupportUrl, admin: { placeholder: 'https://' } },
					{
						name: 'label',
						label: 'Button text',
						type: 'text',
						validate: isSupportLabel,
						admin: { placeholder: 'Support the show' }
					}
				]
			},
			{
				name: 'trackingPrefixes',
				label: 'Stats prefixes',
				type: 'array',
				admin: {
					group: 'Subscribe & stats',
					description: 'Optional download analytics, such as https://op3.dev/e/. Applied to audio links in the feed, in this order.'
				},
				fields: [{ name: 'prefix', type: 'text', required: true, validate: isUrl, admin: { placeholder: 'https://op3.dev/e/' } }]
			}
		]
	};
}

/** Add the podcast collections, the show settings and the embed providers to a highseam config. */
export function podcast(options: PodcastOptions = {}) {
	const media = options.media ?? 'media';
	return (config: CMSConfig): CMSConfig => ({
		...config,
		collections: [episodesCollection(media), peopleCollection(media), pagesCollection(media), audioCollection(options), ...config.collections],
		globals: [showGlobal(media), ...(config.globals ?? [])],
		embeds: {
			...config.embeds,
			providers: [
				...(config.embeds?.providers ?? []),
				...EMBED_PROVIDERS.filter((p) => !config.embeds?.providers?.some((existing) => existing.name === p.name))
			]
		}
	});
}
