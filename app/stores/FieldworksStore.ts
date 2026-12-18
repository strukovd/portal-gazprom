import { defineStore } from 'pinia';
import type { Socket } from 'socket.io-client';
import { portal } from '~/services/portal';
import { statistics as statisticsService, type StatisticsUpdatePayload } from '~/services/statistics';
import { useUserStore } from '~/stores/UserStore';
import type { ControllerArea, ControllerGroup, ControllerAreasPayload, DivisionInfo, DivisionRegion, RouteDetailsPayload } from '~/types/Portal';

// Сводка по набору участков. Маршрут, лежащий в нескольких участках, учитывается один раз
function summarizeAreas(areas: ControllerArea[]) {
	const routes = new Map(areas.flatMap(area => area.routes.map(route => [route.routeCode, route.statistics])));
	let totalSubscribers = 0;
	let totalCollectedReadings = 0;
	let consumptionCount = 0;
	for (const statistics of routes.values()) {
		totalSubscribers += statistics.subscriberCount;
		totalCollectedReadings += statistics.collectedReadings;
		consumptionCount += statistics.consumptionCount;
	}
	return {
		areaCount: areas.length,
		routeCount: routes.size,
		totalSubscribers,
		totalCollectedReadings,
		totalRemainingReadings: totalSubscribers - totalCollectedReadings,
		consumptionCount: Math.round(consumptionCount * 1000) / 1000, // Убираем хвосты сложения дробных чисел
		totalCollectionPercentage: totalSubscribers ? Math.round(totalCollectedReadings / totalSubscribers * 100) : 0,
	};
}
export type AreasSummary = ReturnType<typeof summarizeAreas>;
const DIVISION_COLORS = ['#2563eb', '#9333ea', '#16a34a', '#f97316', '#0891b2'];

function isDivision(child: DivisionRegion | DivisionInfo): child is DivisionInfo {
	return 'key' in child;
}

// Ключи всех филиалов дерева, включая вложенные
function divisionKeys(nodes: DivisionInfo[]): string[] {
	return nodes.flatMap(node => [node.key, ...divisionKeys(node.regions.filter(isDivision))]);
}

export const useFieldworksStore = defineStore('fieldworks', () => {
	const areasData = ref<ControllerAreasPayload | null>(null);
	const controllerGroups = ref<ControllerGroup[]>([]);
	const controllerSelection = ref<{ id: number; mode: 'self' | 'group' } | null>(null);
	const selectedControllerId = computed(() => controllerSelection.value ? String(controllerSelection.value.id) : null);
	let groupsLoaded = false;
	let groupsRequest: Promise<void> | null = null;
	const loadedUserName = ref<string | null>(null);
	let pendingUserName: string | null = null;
	let areasRequest: Promise<ControllerAreasPayload> | null = null;
	let requestId = 0;
	let sessionId = 0;
	const routeDetails = ref<Record<string, RouteDetailsPayload>>({});
	const loading = ref(false);
	let statisticsSocket: Socket | null = null;
	let statisticsSubscribers = 0;
	let statisticsCloseTimer: ReturnType<typeof setTimeout> | null = null;

	// Режим филиалов (ADMIN и руководитель ЦА): участки всех филиалов из v2 грузятся один раз,
	// выбранные филиал и район берутся из URL (?division=bishkek&region=01)
	const router = useRouter();
	// Плитки филиалов видят админы и руководители ЦА (контроллёры с такой должностью), так же проверяет бэк
	const divisionMode = computed(() => {
		const user = useUserStore().userData;
		return user?.role === 'ADMIN' || (user?.role === 'CONTROLLER' && user.position === 'Руководитель ЦА');
	});
	const divisions = ref<DivisionInfo[]>([]);
	const divisionAreas = ref<Record<string, ControllerArea[]>>({});
	let divisionsLoaded = false;
	let divisionsRequest: Promise<void> | null = null;
	const selectedDivision = computed(() => {
		const key = router.currentRoute.value.query.division;
		return divisionMode.value && typeof key === 'string' && key ? key : null;
	});
	const selectedRegion = computed(() => {
		const prefix = router.currentRoute.value.query.region;
		return selectedDivision.value && typeof prefix === 'string' && prefix ? prefix : null;
	});
	watch(() => [useUserStore().userData?.id, useUserStore().token], () => {
		sessionId++;
		requestId++;
		controllerGroups.value = [];
		controllerSelection.value = null;
		groupsLoaded = false;
		groupsRequest = null;
		areasData.value = null;
		loadedUserName.value = null;
		pendingUserName = null;
		areasRequest = null;
		routeDetails.value = {};
		loading.value = false;
		divisions.value = [];
		divisionAreas.value = {};
		divisionsLoaded = false;
		divisionsRequest = null;
		// Сменился пользователь/токен: переподключаем сокет статистики с новым токеном
		if (statisticsSocket) {
			statisticsSocket.close();
			statisticsSocket = null;
			if (statisticsSubscribers) openStatisticsSocket();
		}
	}, { flush: 'sync' });
	const hasSubordinates = computed(() => controllerGroups.value.some(node => node.id !== useUserStore().userData?.id || node.children.length > 0));
	const selectedUser = computed(() => {
		const nodes = [...controllerGroups.value];
		while (nodes.length) {
			const node = nodes.pop()!;
			if (String(node.id) === String(controllerSelection.value?.id)) return node;
			nodes.push(...node.children);
		}
		return null;
	});
	const userName = computed(() => {
		const user = useUserStore().userData;
		if (!hasSubordinates.value) return user?.userName;
		if (!controllerSelection.value || String(controllerSelection.value.id) === String(user?.id)) {
			return selectedUser.value?.name || user?.userName;
		}
		return selectedUser.value?.name;
	});
	const currentData = computed(() => loadedUserName.value === userName.value ? areasData.value : null);
	const allDivisionAreas = computed(() => Object.values(divisionAreas.value).flat());
	// Все филиалы дерева по ключу: сам узел, цепочка от верхнего филиала (для хлебных крошек) и индекс цвета верхнего филиала
	const divisionNodes = computed(() => {
		const nodes = new Map<string, { node: DivisionInfo; path: DivisionInfo[]; colorIndex: number }>();
		const walk = (list: DivisionInfo[], path: DivisionInfo[], colorIndex?: number) => list.forEach((node, index) => {
			nodes.set(node.key, { node, path: [...path, node], colorIndex: colorIndex ?? index });
			walk(node.regions.filter(isDivision), [...path, node], colorIndex ?? index);
		});
		walk(divisions.value, []);
		return nodes;
	});
	const regionNames = computed(() => new Map([...divisionNodes.value.values()].flatMap(({ node }) => node.regions
		.filter(region => !isDivision(region))
		.map(region => [(region as DivisionRegion).prefix, (region as DivisionRegion).regionName]))));
	const selectedNode = computed(() => selectedDivision.value ? divisionNodes.value.get(selectedDivision.value) ?? null : null);
	// Участки филиала вместе с участками вложенных филиалов (Ошгаз включает Баткенскую ЭГС)
	function nodeAreas(node: DivisionInfo): ControllerArea[] {
		return [...(divisionAreas.value[node.key] ?? []), ...node.regions.filter(isDivision).flatMap(nodeAreas)];
	}
	const areas = computed(() => {
		if (divisionMode.value) {
			if (!selectedNode.value) return allDivisionAreas.value;
			const list = nodeAreas(selectedNode.value.node);
			return selectedRegion.value ? list.filter(area => area.areaCode.startsWith(selectedRegion.value!)) : list;
		}
		return currentData.value?.controllers.flatMap(controller => controller.areas) ?? [];
	});
	// Плитки навигации: верхние филиалы, а внутри филиала его районы (по префиксу кода участка, только непустые)
	// и вложенные филиалы, в которые можно провалиться дальше. Всё внутри окрашивается в цвет верхнего филиала
	const divisionCards = computed(() => {
		const divisionCard = (node: DivisionInfo, colorIndex: number) => ({
			key: node.key,
			title: node.name,
			color: DIVISION_COLORS[colorIndex % DIVISION_COLORS.length]!,
			active: false,
			statistics: summarizeAreas(nodeAreas(node)),
		});
		if (!selectedNode.value) return divisions.value.map(divisionCard);

		const { node, colorIndex } = selectedNode.value;
		const ownAreas = divisionAreas.value[node.key] ?? [];
		const prefixes = [...new Set(ownAreas.map(area => area.areaCode.slice(0, 2)))].sort();
		return [
			...prefixes.map(prefix => ({
				key: prefix,
				title: regionNames.value.get(prefix) ?? `Район ${prefix}`,
				color: DIVISION_COLORS[colorIndex % DIVISION_COLORS.length]!,
				active: prefix === selectedRegion.value,
				statistics: summarizeAreas(ownAreas.filter(area => area.areaCode.startsWith(prefix))),
			})),
			...node.regions.filter(isDivision).map(child => divisionCard(child, colorIndex)),
		];
	});
	const selectedDivisionName = computed(() => selectedNode.value?.node.name ?? selectedDivision.value);
	const selectedRegionName = computed(() => selectedRegion.value ? regionNames.value.get(selectedRegion.value) ?? `Район ${selectedRegion.value}` : null);
	const divisionBreadcrumbs = computed(() => [
		{ title: 'Все филиалы', link: '/fieldworks/sectors' },
		...(selectedNode.value?.path ?? []).map(node => ({ title: node.name, link: `/fieldworks/sectors?division=${encodeURIComponent(node.key)}` })),
		...(selectedRegion.value ? [{ title: selectedRegionName.value! }] : []),
	]);

	// Клик по плитке: филиал (в т.ч. вложенный) -> его районы, район -> его участки (повторный клик по району снимает выбор)
	function openDivisionCard(key: string) {
		if (divisionNodes.value.has(key)) return navigateTo({ query: { division: key } });
		return navigateTo({ query: { division: selectedDivision.value ?? undefined, ...(selectedRegion.value === key ? {} : { region: key }) } });
	}

	// Query, который страницы полевых работ передают друг другу, чтобы не терять контекст при переходах
	const contextQuery = computed(() => {
		const query: Record<string, string> = {};
		if (divisionMode.value) {
			if (selectedDivision.value) query.division = selectedDivision.value;
			if (selectedRegion.value) query.region = selectedRegion.value;
		}
		else if (hasSubordinates.value && selectedControllerId.value) query.controller = selectedControllerId.value;
		return query;
	});
	const statistics = computed(() => {
		if (divisionMode.value) return divisions.value.length ? summarizeAreas(areas.value) : undefined;
		const data = currentData.value;
		if (!data) return undefined;
		const totals = data.controllers.reduce((total, controller) => ({
			areaCount: total.areaCount + controller.statistics.areaCount,
			routeCount: total.routeCount + controller.statistics.routeCount,
			totalSubscribers: total.totalSubscribers + controller.statistics.totalSubscribers,
			collectedBySubscriber: total.collectedBySubscriber + controller.statistics.collectedBySubscriber,
			collectedByController: total.collectedByController + controller.statistics.collectedByController,
		}), { areaCount: 0, routeCount: 0, totalSubscribers: 0, collectedBySubscriber: 0, collectedByController: 0 });
		return {
			...totals,
			totalCollectedReadings: data.overallStatistics.collectedReadings,
			totalRemainingReadings: data.overallStatistics.remainingReadings,
			consumptionCount: data.overallStatistics.consumptionCount,
			totalCollectionPercentage: data.overallStatistics.collectionPercentage,
		};
	});

	async function fetchAreas(force = false) {
		const name = userName.value;
		if (!name) throw new Error('Не указано имя контроллёра для загрузки участков');
		if (areasData.value && loadedUserName.value === name && !force) return areasData.value;
		if (areasRequest && pendingUserName === name) return areasRequest;
		const id = ++requestId;
		areasData.value = null;
		pendingUserName = name;
		loading.value = true;
		areasRequest = (async () => {
			try {
				const response = await portal.fetchAreas(name);
				if (!response.success) throw new Error('Не удалось загрузить участки контроллёра');
				if (id === requestId && name === userName.value) {
					loadedUserName.value = name;
					areasData.value = response.data;
				}
				return response.data;
			}
			finally {
				if (id === requestId) {
					loading.value = false;
					areasRequest = null;
					pendingUserName = null;
				}
			}
		})();
		return areasRequest;
	}

	async function fetchDivisions(silent = false) {
		if (divisionsLoaded && !silent) return;
		if (divisionsRequest) return divisionsRequest;
		const session = sessionId;
		if (!silent) loading.value = true;
		divisionsRequest = (async () => {
			try {
				const info = await portal.fetchDivisions();
				if (!info.success) throw new Error('Не удалось загрузить список филиалов');
				const keys = divisionKeys(info.data);
				const responses = await Promise.all(keys.map(key => portal.fetchDivisionAreas(key)));
				if (session !== sessionId) return;
				if (responses.some(response => !response.success)) throw new Error('Не удалось загрузить участки филиалов');
				divisions.value = info.data;
				divisionAreas.value = Object.fromEntries(keys.map((key, index) => [key, responses[index]!.data]));
				divisionsLoaded = true;
			}
			finally {
				if (session === sessionId) {
					loading.value = false;
					divisionsRequest = null;
				}
			}
		})();
		return divisionsRequest;
	}

	async function fetchForRole(controllerId?: string) {
		if (divisionMode.value) return fetchDivisions();
		const session = sessionId;
		if (controllerId && Number.isFinite(Number(controllerId)) && controllerId !== selectedControllerId.value) {
			controllerSelection.value = { id: Number(controllerId), mode: 'self' };
		}
		if (!groupsLoaded) {
			if (!groupsRequest) {
				loading.value = true;
				groupsRequest = portal.fetchControllerPositions().then(response => {
					if (session !== sessionId) return;
					if (!response.success) throw new Error('Не удалось загрузить список контроллёров');
					controllerGroups.value = Array.isArray(response.data) ? response.data : response.data ? [response.data] : [];
					groupsLoaded = true;
				}).finally(() => {
					if (session === sessionId) {
						loading.value = false;
						groupsRequest = null;
					}
				});
			}
			await groupsRequest;
		}
		if (session !== sessionId) return;
		if (!hasSubordinates.value) {
			controllerSelection.value = null;
			return fetchAreas();
		}
		const user = useUserStore().userData;
		if (!controllerSelection.value && user) {
			controllerSelection.value = { id: Number(user.id), mode: 'self' };
		}
		if (userName.value) return fetchAreas();
		requestId++;
		areasData.value = null;
		areasRequest = null;
		pendingUserName = null;
		loadedUserName.value = null;
		loading.value = false;
	}

	async function fetchRoute(code: string, force = false): Promise<RouteDetailsPayload | null> {
		const session = sessionId;
		await fetchForRole();
		if (session !== sessionId) return null;
		if (hasSubordinates.value && !selectedControllerId.value) return null;
		const knownAreas = divisionMode.value ? allDivisionAreas.value : areas.value;
		if (!knownAreas.some(area => area.routes.some(route => route.routeCode === code))) return null;
		const key = `${hasSubordinates.value ? selectedControllerId.value : useUserStore().userData?.id}:${code}`;
		if (!routeDetails.value[key] || force) {
			const response = await portal.fetchRouteByCode(code);
			if (session !== sessionId) return null;
			if (!response.success) throw new Error('Не удалось загрузить маршрут');
			routeDetails.value[key] = response.data;
		}
		return routeDetails.value[key];
	}

	// Тихо перезагружает уже показанные участки (без скелетона), например после переподключения сокета,
	// чтобы подтянуть обновления, пропущенные пока сокет был отключён
	async function refreshAreas() {
		if (divisionMode.value) {
			if (divisionsLoaded) await fetchDivisions(true);
			return;
		}
		const name = loadedUserName.value;
		if (!name || areasRequest || name !== userName.value) return;
		const id = requestId;
		const response = await portal.fetchAreas(name);
		if (response.success && id === requestId && name === loadedUserName.value) areasData.value = response.data;
	}

	function applyStatisticsUpdate(update: StatisticsUpdatePayload) {
		if (divisionMode.value) return applyDivisionStatisticsUpdate(update);
		const data = currentData.value;
		const controller = data?.controllers.find(item => String(item.controllerId) === String(update.controllerId));
		if (!data || !controller) return;

		for (const updatedArea of update.areas) {
			const area = controller.areas.find(item => item.areaCode === updatedArea.areaCode);
			if (!area) continue;
			area.statistics = updatedArea.statistics;
			for (const updatedRoute of updatedArea.routes) {
				const route = area.routes.find(item => item.routeCode === updatedRoute.routeCode);
				if (route) route.statistics = updatedRoute.statistics;
			}
		}

		// overallStatistics из сокета считается по всем контроллёрам (для ADMIN) или по одному,
		// а на странице показывается сумма по загруженным контроллёрам, поэтому пересчитываем сами
		const loadedAreas = data.controllers.flatMap(item => item.areas);
		const collectedReadings = loadedAreas.reduce((sum, area) => sum + area.statistics.collectedReadings, 0);
		const remainingReadings = loadedAreas.reduce((sum, area) => sum + area.statistics.remainingReadings, 0);
		const total = collectedReadings + remainingReadings;
		data.overallStatistics = {
			collectedReadings,
			remainingReadings,
			consumptionCount: loadedAreas.reduce((sum, area) => sum + area.statistics.consumptionCount, 0),
			collectionPercentage: total ? Math.round(collectedReadings / total * 100) : 0,
		};
		data.lastUpdated = update.lastUpdated;
	}

	// В режиме филиалов участки собраны по всем контроллёрам, а событие приходит по одному контроллёру,
	// поэтому обновляем маршруты по коду (статистика маршрута общая), а статистику участков пересчитываем из маршрутов
	function applyDivisionStatisticsUpdate(update: StatisticsUpdatePayload) {
		const updatedRoutes = new Map(update.areas.flatMap(area => area.routes.map(route => [route.routeCode, route.statistics])));
		for (const area of allDivisionAreas.value) {
			let changed = false;
			for (const route of area.routes) {
				const routeStatistics = updatedRoutes.get(route.routeCode);
				if (!routeStatistics) continue;
				route.statistics = routeStatistics;
				changed = true;
			}
			if (!changed) continue;
			const summary = summarizeAreas([area]);
			area.statistics = {
				collectedReadings: summary.totalCollectedReadings,
				remainingReadings: summary.totalRemainingReadings,
				consumptionCount: summary.consumptionCount,
				collectionPercentage: summary.totalCollectionPercentage,
			};
		}
	}

	// Сокет статистики нужен только на страницах участков: страницы вызывают connect при монтировании
	// и disconnect при размонтировании. Закрытие отложено, чтобы при переходе между страницами участков
	// сокет не переподключался
	function connectStatistics() {
		statisticsSubscribers++;
		if (statisticsCloseTimer) clearTimeout(statisticsCloseTimer);
		statisticsCloseTimer = null;
		if (!statisticsSocket) openStatisticsSocket();
	}

	function openStatisticsSocket() {
		statisticsSocket = statisticsService.connectSocket({
			onConnect: () => refreshAreas().catch(error => console.warn('Не удалось обновить участки после подключения сокета:', error)),
			onUpdate: applyStatisticsUpdate,
		});
	}

	function disconnectStatistics() {
		statisticsSubscribers = Math.max(statisticsSubscribers - 1, 0);
		if (statisticsSubscribers || statisticsCloseTimer) return;
		statisticsCloseTimer = setTimeout(() => {
			statisticsCloseTimer = null;
			if (statisticsSubscribers) return;
			statisticsSocket?.close();
			statisticsSocket = null;
		}, 1000);
	}

	return {
		divisionMode, divisionCards, divisionBreadcrumbs, openDivisionCard, selectedDivision, selectedRegion, selectedDivisionName, selectedRegionName, regionNames, contextQuery,
		connectStatistics, disconnectStatistics, areasData, controllerGroups, controllerSelection, selectedControllerId, areas, statistics, loading, hasSubordinates, fetchAreas, fetchForRole, fetchRoute };
});
