import { io, type Socket } from 'socket.io-client';
import { useUserStore } from '~/stores/UserStore';
import type { ControllerArea, ControllerRoute } from '~/types/Portal';

// Событие statistics.updated из gazprom-api (namespace /statistics)
// Приходят только изменившиеся участки одного контроллёра
export type StatisticsUpdatePayload = {
	controllerId: string;
	controllerName: string;
	areas: {
		areaCode: string;
		statistics: ControllerArea['statistics'];
		routes: { routeCode: string; statistics: ControllerRoute['statistics'] }[];
	}[];
	overallStatistics: ControllerArea['statistics'];
	lastUpdated: string;
};
export type StatisticsSocketHandlers = {
	onUpdate?: (update: StatisticsUpdatePayload) => void;
	onConnect?: () => void;
};

export const statistics = {
	connectSocket(handlers: StatisticsSocketHandlers = {}): Socket | null {
		if (import.meta.server) return null;

		const config = useRuntimeConfig();
		let socket: Socket;

		try {
			const token = useUserStore().token;
			if (!token) return null;
			socket = io(String(config.public.STATISTICS_WS_URL), {
				transports: ['websocket'],
				auth: { token },
			});
		}
		catch (error) {
			console.error('Не удалось создать сокет статистики:', error);
			return null;
		}

		socket.on('connect', () => handlers.onConnect?.());
		socket.on('connect_error', error => console.warn('Не удалось подключиться к сокету статистики:', error.message));
		socket.on('statistics.updated', (payload: StatisticsUpdatePayload | string) => {
			try {
				handlers.onUpdate?.(typeof payload === 'string' ? JSON.parse(payload) : payload);
			}
			catch (error) {
				console.error('Ошибка при чтении статистики из сокета:', error);
			}
		});

		return socket;
	}
};
