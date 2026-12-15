export type ReadingsResponse = {
	data: ReadingPayload[];
	total: number;
	page: number;
	limit: number;
	totalPages: number;
};

export type ControllerGroup = {
	id: number;
	name: string;
	position?: string | null;
	children: ControllerGroup[];
};
export type ControllerResponse<T> = {
	success: boolean;
	data: T;
};
export type ControllerGroupsResponse = ControllerResponse<ControllerGroup | ControllerGroup[] | null>;
export type ReadingsQuery = {
	success?: boolean;
	date?: string;
	sortOrder?: 'ASC' | 'DESC';
	page?: number;
	size?: number;
};
export type ReadingPayload = {
	id: number;
	readingId: number;
	reading: number;
	created: string;
	success: boolean;
	facility: {
		name: string;
		account: string;
	};
};

// ---

export type ControllerAreasResponse = ControllerResponse<ControllerAreasPayload>;
export type ControllerAreasPayload = {
	controllers: Controller[];
	overallStatistics: {
		collectedReadings: number;
		remainingReadings: number;
		consumptionCount: number;
		collectionPercentage: number;
	};
	lastUpdated: string;
};
export type Controller = {
	controllerId: string;
	controllerName: string;
	controllerPosition: string;
	areas: ControllerArea[];
	statistics: {
		areaCount: number;
		routeCount: number;
		totalSubscribers: number;
		totalCollectedReadings: number;
		collectedBySubscriber: number;
		collectedByController: number;
		totalRemainingReadings: number;
		totalCollectionPercentage: number;
		consumptionCount: number;
	};
};

export type ControllerArea = {
	areaCode: string;
	routes: ControllerRoute[];
	statistics: {
		collectedReadings: number;
		remainingReadings: number;
		consumptionCount: number;
		collectionPercentage: number;
	};
	controllers?: { controllerId: string; controllerName: string }[]; // Только в v2 (участки филиала)
};

// v2: дерево филиалов. В regions лежат районы (prefix -> название) и вложенные филиалы (key),
// например Баткенская ЭГС внутри Ошгаза. Статистику из info не используем,
// считаем сами по участкам, чтобы цифры плиток совпадали со списком участков
export type DivisionRegion = { prefix: string; regionName: string };
export type DivisionInfo = {
	key: string;
	name: string;
	regions: (DivisionRegion | DivisionInfo)[];
};
export type DivisionInfoResponse = ControllerResponse<DivisionInfo[]>;
export type DivisionAreasResponse = ControllerResponse<ControllerArea[]>;

export type ControllerRoute = {
	routeCode: string;
	streets: ControllerStreet[];
	statistics: {
		subscriberCount: number;
		streetCount: number;
		collectedReadings: number;
		consumptionCount: number;
		collectionPercentage: number;
	};
};

export type ControllerStreet = {
	street: string;
	subscriberCount: number;
};

export type ControllerSubscriber = Record<string, unknown> & {
	subscriberId: string;
	accountNo: string;
	fullName: string;
	addressText: string;
	house: string;
	apartment: string;
	region: string;
	city: string;
	street: string;
	houseNo: string;
	building: string;
	block: string;
	flat: string;
	routeCode: string;
	meterSerial: string;
	meterModel: string;
	consumption: number;
	reading?: number;
	debtGas?: number;
	penalty?: number;
	lastPayment?: string;
	status: string;
};

// ---



// ---


export type RouteDetailsResponse = ControllerResponse<RouteDetailsPayload>;
export type RouteDetailsPayload = {
	routeCode: string;
	streets: RouteDetailsStreet[];
	statistics: ControllerRoute['statistics'];
};
export type RouteDetailsStreet = {
	street: string;
	subscribers: ControllerSubscriber[]; 
};
