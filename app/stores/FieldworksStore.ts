import { defineStore } from 'pinia';
import type { Socket } from 'socket.io-client';
import { portal } from '~/services/portal';
import { statistics as statisticsService, type StatisticsUpdatePayload } from '~/services/statistics';
import { useUserStore } from '~/stores/UserStore';
import type { ControllerGroup, ControllerAreasPayload, RouteDetailsPayload } from '~/types/Portal';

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
	const areas = computed(() => currentData.value?.controllers.flatMap(controller => controller.areas) ?? []);
	const statistics = computed(() => {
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

	async function fetchForRole(controllerId?: string) {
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
		if (!areas.value.some(area => area.routes.some(route => route.routeCode === code))) return null;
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
		const name = loadedUserName.value;
		if (!name || areasRequest || name !== userName.value) return;
		const id = requestId;
		const response = await portal.fetchAreas(name);
		if (response.success && id === requestId && name === loadedUserName.value) areasData.value = response.data;
	}

	function applyStatisticsUpdate(update: StatisticsUpdatePayload) {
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

	return { connectStatistics, disconnectStatistics, areasData, controllerGroups, controllerSelection, selectedControllerId, areas, statistics, loading, hasSubordinates, fetchAreas, fetchForRole, fetchRoute };
});
