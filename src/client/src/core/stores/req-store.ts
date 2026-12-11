import {computed, ref, watch} from 'vue'
import {createSharedComposable, syncRef} from '@vueuse/core'
import {Req, ReqService} from '@'

function cloneValue<T>(value: T): T {
	if (value === null || typeof value !== 'object' || value instanceof File)
		return value
	if (Array.isArray(value))
		return value.map(cloneValue) as T
	return Object.fromEntries(
		Object.entries(value).map(([key, val]) => [key, cloneValue(val)])
	) as T
}

export const useReqStore = createSharedComposable(() => {
	const
		req$ = ref(new Req()),
		reqs$ = ref([req$.value]),

		touched$ = ref(false),
		watcherTouched = watch(req$, () => touched$.value = true, {deep: true}),

		// #region - sync

		reqUrl$ = computed({
			get: () => req$.value.url,
			set: value => req$.value.url = value,
		}),
		reqParams$ = computed({
			get: () => req$.value.params.rows,
			set: value => req$.value.params.rows = value,
		}),
		syncReq = syncRef(reqUrl$, reqParams$, {direction: 'both', transform: {
			ltr: value => ReqService.extractUrlParams(value, reqParams$.value),
			rtl: value => {
				try {
					const search = '?' + value
						.filter(({disable, key}) => !disable && key)
						.map(({key, value}) => `${
							encodeURIComponent(key.toWellFormed())
						}${value ? '=' : ''}${
							encodeURIComponent(value.toWellFormed())
						}`)
						.join('&')
					return reqUrl$.value.split('?')[0] + (search === '?' ? '' : search)
				}
				catch (error) {
					return reqUrl$.value
				}
			},
		}}),

		// #endregion

		store = {
			req$,
			reqs$,
			touched$,

			open(req?: Req) {
				const oldReq = req$.value
				if (req)
					req$.value = req
				else {
					const reqs = reqs$.value
					reqs.push(
						req$.value = req = Object.assign(new Req(), {
							id: Math.max(-1, ...reqs.map(({id}) => id)) + 1,
						})
					)
				}
				req.patchView(oldReq)
			},

			close() {
				const
					reqs = reqs$.value,
					index = reqs.indexOf(req$.value),
					closed = reqs.splice(index, 1)
				closed.forEach(req => req.fetching = false)
				store.open(reqs[Math.min(index, reqs.length - 1)])
			},

			duplicate() {
				const
					reqs = reqs$.value,
					req = Object.assign(
						new Req(),
						cloneValue(Object.assign({}, req$.value, {
							_state: 'idle',
							_abort: null,
							fetchRepeat: false,
							fetchStats: null,
							result: null,
						} as Partial<Req>)),
						{
							id: Math.max(-1, ...reqs.map(({id}) => id)) + 1,
						}
					)
				reqs.splice(reqs.indexOf(req$.value) + 1, 0, req)
				store.open(req)
			},

			closeAll(keepOpen?: boolean) {
				reqs$.value.splice(0, Infinity, ...keepOpen ? [req$.value] : [])
					.forEach(req => req.fetching = false)
				if (!keepOpen)
					store.open()
			},
		}

	return store
})
