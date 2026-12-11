<template>
	<button type="button" :class="['division-card', { active }]" :style="{ '--dc-color': color }">
		<div class="dc-header">
			<span class="dc-title">{{ title }}</span>
			<span class="dc-percent"><Incrementator :value="statistics.totalCollectionPercentage"/>%</span>
		</div>
		<BaseProgressBar :percent="statistics.totalCollectionPercentage" height=".4em" :color="color"/>
		<div class="dc-values">
			<div class="dc-value subscribers">
				<span class="dc-label">Абонентов</span>
				<span class="dc-number"><Incrementator :value="statistics.totalSubscribers"/></span>
			</div>
			<div class="dc-value collected">
				<span class="dc-label">Собрано</span>
				<span class="dc-number"><Incrementator :value="statistics.totalCollectedReadings"/></span>
			</div>
			<div class="dc-value remaining">
				<span class="dc-label">Не собрано</span>
				<span class="dc-number"><Incrementator :value="statistics.totalRemainingReadings"/></span>
			</div>
			<div class="dc-value consumption">
				<span class="dc-label">Расход газа, м³</span>
				<span class="dc-number"><Incrementator :value="statistics.consumptionCount"/></span>
			</div>
		</div>
	</button>
</template>

<script lang="ts" setup>
import BaseProgressBar from '~/components/common/base/charts/BaseProgressBar.vue';
import Incrementator from '~/components/common/Incrementator.vue';
import type { AreasSummary } from '~/stores/FieldworksStore';

defineProps<{
	title: string;
	statistics: AreasSummary;
	color: string;
	active?: boolean;
}>();
</script>

<style lang="scss">
.division-card {
	display: grid;
	gap: .7em;
	min-width: 0;
	padding: 1em;
	font: inherit;
	text-align: left;
	color: #0f172a;
	background: #ffffff;
	border: 1.5px solid color-mix(in srgb, var(--dc-color) 35%, #ffffff);
	border-radius: 14px;
	box-shadow: 0 5px 14px rgba(15, 23, 42, .06);
	cursor: pointer;
	transition: box-shadow .2s, transform .2s, border-color .2s;

	&:hover {
		box-shadow: 0 8px 20px rgba(15, 23, 42, .12);
		transform: translateY(-1px);
	}

	&:focus-visible {
		outline: 2px solid var(--dc-color);
		outline-offset: 2px;
	}

	&.active {
		border-color: var(--dc-color);
		background: color-mix(in srgb, var(--dc-color) 4%, #ffffff);
	}

	.dc-header {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: .5em;

		.dc-title {
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
			font-size: 1.05rem;
			font-weight: 800;
		}

		.dc-percent {
			flex-shrink: 0;
			color: #64748b;
			font-size: .78rem;
			font-weight: 700;
		}
	}

	.dc-values {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: .45em;

		.dc-value {
			display: grid;
			gap: .2em;
			min-width: 0;
			padding: .55em .65em;
			border-radius: 9px;

			.dc-label {
				overflow: hidden;
				text-overflow: ellipsis;
				white-space: nowrap;
				font-size: .62rem;
				font-weight: 700;
				text-transform: uppercase;
				opacity: .85;
			}

			.dc-number {
				overflow: hidden;
				text-overflow: ellipsis;
				white-space: nowrap;
				font-size: 1.15rem;
				font-weight: 800;
			}

			&.subscribers {
				color: #1d4ed8;
				background: #eff6ff;
			}

			&.collected {
				color: #15803d;
				background: #f0fdf4;
			}

			&.remaining {
				color: #b45309;
				background: #fffbeb;
			}

			&.consumption {
				color: #7e22ce;
				background: #faf5ff;
			}
		}
	}
}
</style>
