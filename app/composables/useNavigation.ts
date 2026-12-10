export type NavigationLink = {
	title?: string
	shortTitle?: string // Короткая подпись для нижней навигации на мобильных
	link?: string
	icon?: string
	action?: () => void
	disabled?: boolean
	spacer?: boolean
	class?: string
	children?: NavigationLink[]
}

export const useNavigation = () => {
	const userStore = useUserStore();
	const links = computed<NavigationLink[]>(() => {
		if (userStore.userData?.role === 'CONTROLLER') {
			return [
				{ title: 'Полевые работы', link: '/fieldworks/sectors', icon: 'mdi-clipboard-edit' },
				{ title: 'Настройки', link: '/settings', icon: 'mdi-cog' },
				{ spacer: true, class: 'spacer' },
				{ title: 'Выход', action: userStore.logout, icon: 'mdi-logout' },
			];
		}

		return [
			{ title: 'Панель правления', shortTitle: 'Панель', link: '/', icon: 'mdi-view-dashboard' },
			{ title: 'Оперативные новости', shortTitle: 'Новости', link: '/news', icon: 'mdi-newspaper' },
			{ spacer: true, class: 'splitter' },
			{ title: 'Данные абонента', shortTitle: 'Абонент', link: '/profile', icon: 'mdi-account' },
			{ spacer: true, class: 'splitter' },
			{ title: 'Тарифы', link: '/tariffs', icon: 'mdi-currency-usd' },
			{ title: 'Офисы обслуживания', shortTitle: 'Офисы', link: '/offices', icon: 'mdi-office-building' },
			{ title: 'Жалобы', link: '/complaints', icon: 'mdi-alert-circle' },
			{ title: 'Полевые работы', link: '/fieldworks/sectors', icon: 'mdi-clipboard-edit' },
			{ spacer: true, class: 'spacer' },
			{ title: 'Настройки', link: '/settings', icon: 'mdi-cog' },
			{ title: 'Выход', action: userStore.logout, icon: 'mdi-logout' },
		];
	});

	return { links };
};
