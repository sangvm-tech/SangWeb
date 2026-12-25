// One roster and one work-state policy for both views. Agent keys may be opaque strings.
const AgencyTeam = (() => {
  const priorities = ['IN_PROGRESS', 'REVISING', 'WAITING_CEO', 'BLOCKED', 'WAITING_INPUT', 'FAILED',
    'READY', 'WAITING_DEPENDENCY', 'PLANNED']
  function people(boot, state) {
    return Object.values({ ...boot.roles, ...Object.fromEntries(state.agents.map(a => [a.id, a])) })
  }
  function duty(agents, tasks) {
    const assignments = new Map()
    for (const task of tasks) {
      const rank = priorities.indexOf(task.status)
      if (rank < 0) continue
      const key = String(task.assigned_agent)
      let item = assignments.get(key)
      if (!item) assignments.set(key, item = {count: 0, rank: Infinity})
      item.count++
      if (rank < item.rank) Object.assign(item, {rank, job: task})
    }
    return agents.map(a => {
      const {count = 0, rank = Infinity, job} = assignments.get(String(a.id)) || {}
      return {...a, job, active: rank < 2, waiting: rank >= 2 && rank < 6, count}
    })
  }
  return {people, duty}
})()
