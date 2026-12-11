import type { ControllerGroupsResponse, ControllerAreasResponse, RouteDetailsResponse, DivisionInfoResponse, DivisionAreasResponse } from '~/types/Portal';

export type UserRoles = `ADMIN` | `CONTRACTOR` | `CONTROLLER` | `CALLCENTER` | `CALLCENTER_MANAGER` | `CALLCENTER_COMPLAINT_ASSIGNEE`;
export type AuthBody = {
	login: string;
	password: string;
}
export type AuthResponse = {
	success: boolean;
	token: string;
	userData: {
		contractorId: number;
		id: number;
		login: string;
		role: string;
	};
}
export type UserBody = {
	login: string;
	password: string;
	name: string;
	phone: string;
	role: UserRoles;
	isActive: boolean;
	parentUserId?: number | null;
	position?: string;
	subDivision?: string;
}
export type UsersQuery = {
	isActive: boolean;
	role: UserRoles;
	search: string;
	size: number;
	page: number;
}
export type UserPayload = {
	id: number;
	login: string;
	name?: string;
	phone?: string;
	parentUserId?: number | null;
	position?: string | null;
	subDivision?: UserSubDivision | null;
	role: UserRoles | string;
	isActive: boolean;
	contractorId: null;
	created: string;
}
export type UserResponse = {
    success: true;
    data: UserPayload;
}
export type UserSubDivision = {
	key: string;
	name: string;
	egsTitle: string;
	division: { key: string; name: string };
};
export type UserOptionsResponse<T> = {
	success: boolean;
	data: T[];
};
export type UsersResponse = {
    success: true;
    data: UserPayload[];
	pagination: {
		page: number;
		size: number;
		total: number;
		totalPages: number;
	}
}
export type IssuePayload = {
	summary: string;
    date: string; // 22.09.2025
    issueStatus: string;
    issueKey: string;
    address: string;
    invoices: [{
        id: number;
        amount: string;
        payed: boolean;
        created: string;
        service: string;
        createdBy: string;
    }];
}
export type IssueListResponse = {
	success: boolean;
	data: IssuePayload[];
	pagination: {
		page: number;
		size: number;
		total: string;
		totalPages: number;
	};
}



export const portal = {
	fetchSubDivisions() {
		const { $fetchApi } = useNuxtApp();
		return $fetchApi<UserOptionsResponse<UserSubDivision>>('/v1/portal/options/subdivisions', { method: 'GET' });
	},
	fetchPositions() {
		const { $fetchApi } = useNuxtApp();
		return $fetchApi<UserOptionsResponse<string>>('/v1/portal/options/positions', { method: 'GET' });
	},
	auth(body: Partial<AuthBody> = {}): Promise<AuthResponse> {
		const { $fetchApi } = useNuxtApp();

		return $fetchApi<AuthResponse>('/v1/portal/auth', {
			method: 'POST',
			body
		});
	},

	createUser(body: UserBody) {
		const { $fetchApi } = useNuxtApp();

		return $fetchApi<{ success: boolean; }>('/v1/portal/users', {
			method: 'POST',
			body
		});
	},

	fetchUserList(query: Partial<UsersQuery> = {}) {
		const { $fetchApi } = useNuxtApp();

		return $fetchApi<UsersResponse>('/v1/portal/users', {
			method: 'GET',
			query
		});
	},

	fetchUser(query: { id: number }) {
		const { $fetchApi } = useNuxtApp();

		return $fetchApi<UserResponse>('/v1/portal/users', {
			method: 'GET',
			query
		});
	},

	updateUser(id: number, body: Omit<UserBody, 'login' | 'password'>) {
		const { $fetchApi } = useNuxtApp();

		return $fetchApi<unknown>(`/v1/portal/users/${id}`, {
			method: 'PATCH',
			body
		});
	},

	deleteUser(id: number) {
		const { $fetchApi } = useNuxtApp();

		return $fetchApi<{ success: boolean }>(`/v1/portal/users/${id}`, {
			method: 'DELETE'
		});
	},

	changePassword(id: number, body: { oldPassword: string; newPassword: string }) {
		const { $fetchApi } = useNuxtApp();

		return $fetchApi<{ success: boolean }>(`/v1/portal/users/${id}/password`, {
			method: 'PATCH',
			body
		});
	},

	setPassword(id: number, body: { newPassword: string }) {
		const { $fetchApi } = useNuxtApp();

		return $fetchApi<{ success: boolean }>(`/v1/portal/users/${id}/password`, {
			method: 'PUT',
			body
		});
	},

	fetchIssues(id: number, query: { page: number; size: number; search?: string }) {
		const { $fetchApi } = useNuxtApp();

		return $fetchApi<IssueListResponse>(`/v1/portal/issues`, {
			method: 'GET',
			query
		});
	},
	
	/** Список групп (контроллёров) */
	fetchControllerPositions() {
		const { $fetchApi } = useNuxtApp();

		return $fetchApi<ControllerGroupsResponse>('/v1/portal/controllers/positions', {
			method: 'GET'
		});
	},

	/** Список маршрутов контроллёра */
	fetchAreas(userName: string) { // Участки\сектора
		const { $fetchApi } = useNuxtApp();

		return $fetchApi<ControllerAreasResponse>(`/v1/portal/controllers/areas`, {
			query: { userName },
			method: 'GET'
		});
	},

	fetchDivisions() { // v2: филиалы с районами (только ADMIN)
		const { $fetchApi } = useNuxtApp();

		return $fetchApi<DivisionInfoResponse>('/v2/portal/controllers/info', {
			method: 'GET'
		});
	},

	fetchDivisionAreas(divisionKey: string) { // v2: участки филиала по всем контроллёрам (только ADMIN)
		const { $fetchApi } = useNuxtApp();

		return $fetchApi<DivisionAreasResponse>('/v2/portal/controllers/areas', {
			query: { filter: 'region', value: divisionKey }, // filter=region на бэке означает филиал
			method: 'GET'
		});
	},

	fetchRouteByCode(code: string) { // Детали маршрута с абонентами
		const { $fetchApi } = useNuxtApp();

		return $fetchApi<RouteDetailsResponse>(`/v1/portal/controllers/routes/${code}`, {
			method: 'GET'
		});
	}
};
