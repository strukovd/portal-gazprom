// https://nuxt.com/docs/api/configuration/nuxt-config

// Переменные из .env, без которых сборку выпускать нельзя (в SPA значения вшиваются в бандл при сборке)
const REQUIRED_ENV = [
	'NUXT_PUBLIC_API_TOKEN',
	'NUXT_PUBLIC_API_BASE_URL',
	'NUXT_PUBLIC_CALL_GAS_BASE_URL',
	'NUXT_PUBLIC_PORTAL_BASE_URL',
	'NUXT_PUBLIC_NOTIFICATIONS_WS_URL',
	'NUXT_PUBLIC_STATISTICS_WS_URL',
];

export default defineNuxtConfig({
	ssr: false,
	devServer: {
		host: '0.0.0.0',
		port: 3000,
	},
	compatibilityDate: '2025-07-15',
	devtools: { enabled: false },
	css: [
		'@mdi/font/css/materialdesignicons.min.css',
		'~/assets/styles/global.scss'
	],
	nitro: { // Для генерации статических файлов
		preset: 'github-pages',
	},
	app: {
		head: {
			title: 'Portal',
			meta: [
				{ charset: 'utf-8' },
				{ name: 'viewport', content: 'width=device-width, initial-scale=1' },
			],
			link: [
				{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }
			]
		},
		baseURL: process.env.BASE_URL ?? '/',
	},
	modules: [
		'@pinia/nuxt', '@nuxt/eslint', '@nuxt/fonts', 'nuxt-echarts', 'nuxt-aos', '@vite-pwa/nuxt',
		// Проверка .env: на build/generate роняем сборку, на dev только предупреждаем. На nuxt prepare (npm install) не срабатывает
		(_options, nuxt) => {
			nuxt.hook('build:before', () => {
				if (nuxt.options._prepare) return;
				const missing = REQUIRED_ENV.filter(key => !process.env[key]?.trim());
				if (!missing.length) {
					if (!nuxt.options.dev) console.info(`[env] API: ${process.env.NUXT_PUBLIC_API_BASE_URL}`);
					return;
				}
				const message = `[env] Не заданы переменные окружения (нет .env?): ${missing.join(', ')}`;
				if (nuxt.options.dev) console.warn(message);
				else throw new Error(message);
			});
		},
	],
	pwa: {
		registerType: 'autoUpdate',
		manifest: {
			name: 'Портал Газпром',
			short_name: 'Портал',
			lang: 'ru',
			theme_color: '#2563ea',
			background_color: '#ffffff',
			display: 'standalone',
		},
		pwaAssets: {
			image: 'public/favicon.svg',
		},
		generateSW: {
			globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
		},
	},
	runtimeConfig: {
		public: {
			ARGV: process.argv,
			API_TOKEN: process.env.NUXT_PUBLIC_API_TOKEN,
			API_BASE_URL: process.env.NUXT_PUBLIC_API_BASE_URL ?? 'https://api.gazprom.kg/api',
			CALL_GAS_BASE_URL: process.env.NUXT_PUBLIC_CALL_GAS_BASE_URL ?? 'https://api.gazprom.kg/api',
			PORTAL_BASE_URL: process.env.NUXT_PUBLIC_PORTAL_BASE_URL ?? 'https://api.gazprom.kg/api',
			NOTIFICATIONS_WS_URL: process.env.NUXT_PUBLIC_NOTIFICATIONS_WS_URL ?? 'wss://api.gazprom.kg/notifications',
			STATISTICS_WS_URL: process.env.NUXT_PUBLIC_STATISTICS_WS_URL ?? 'wss://api.gazprom.kg/statistics',
		},
	},
	fonts: {
		families: [
			{ name: 'Roboto', provider: 'fontsource', weights: [300, 400, 700] },
		]
	},
	echarts: {
		renderer: 'canvas',
		charts: ['BarChart', 'LineChart', 'PieChart', 'GaugeChart', 'RadarChart', 'ScatterChart'],
		components: ['TitleComponent', 'TooltipComponent', 'GridComponent', 'LegendComponent', 'DataZoomComponent', 'VisualMapComponent'],
		features: ['LabelLayout', 'UniversalTransition']
	}
})
