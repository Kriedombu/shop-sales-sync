// 화면(클라이언트 컴포넌트)이 서버 동작을 가져오는 단 하나의 곳 — 동작마다 safe()로 감싼다(lib/client/safe-action.ts).
// 화면이 "use server" 파일을 직접 가져오면 test/unit/client-actions.test.mjs가 빨강(재현 R-311 · R-312)
import { safe } from "@/lib/client/safe-action"
import * as home from "./actions"
import * as agent from "./agent/actions"
import * as collect from "./collect/actions"
import * as collect_faults from "./collect/faults/actions"
import * as connections from "./connections/actions"
import * as notifications from "./notifications/actions"
import * as recon from "./recon/actions"
import * as settings_costs from "./settings/costs/actions"
import * as settings_members from "./settings/members/actions"
import * as settings_notify from "./settings/notify/actions"

// actions.ts
export const saveTiles = safe(home.saveTiles)
// agent/actions.ts
export const askAgent = safe(agent.askAgent)
export const readAgentRun = safe(agent.readAgentRun)
export const approveProposal = safe(agent.approveProposal)
export const rejectProposal = safe(agent.rejectProposal)
export const recheckProposal = safe(agent.recheckProposal)
// collect/actions.ts
export const collectNow = safe(collect.collectNow)
export const recollect = safe(collect.recollect)
export const resync = safe(collect.resync)
export const cancelRun = safe(collect.cancelRun)
export const ack = safe(collect.ack)
export const rerun = safe(collect.rerun)
// collect/faults/actions.ts
export const setFault = safe(collect_faults.setFault)
export const clearFaults = safe(collect_faults.clearFaults)
// connections/actions.ts
export const pause = safe(connections.pause)
export const resume = safe(connections.resume)
export const saveThreshold = safe(connections.saveThreshold)
export const addFile = safe(connections.addFile)
export const testConn = safe(connections.testConn)
export const reconnect = safe(connections.reconnect)
export const newSecret = safe(connections.newSecret)
export const checkBank = safe(connections.checkBank)
export const connectBankAccount = safe(connections.connectBankAccount)
export const previewFile = safe(connections.previewFile)
export const uploadFile = safe(connections.uploadFile)
export const addRows = safe(connections.addRows)
// notifications/actions.ts
export const markRead = safe(notifications.markRead)
// recon/actions.ts
export const resolveRecon = safe(recon.resolveRecon)
export const reopenRecon = safe(recon.reopenRecon)
export const linkRecon = safe(recon.linkRecon)
export const unlinkRecon = safe(recon.unlinkRecon)
export const findLinkCandidates = safe(recon.findLinkCandidates)
// settings/costs/actions.ts
export const setCosts = safe(settings_costs.setCosts)
export const importCosts = safe(settings_costs.importCosts)
export const setTargets = safe(settings_costs.setTargets)
// settings/members/actions.ts
export const inviteMember = safe(settings_members.inviteMember)
export const setMemberRole = safe(settings_members.setMemberRole)
export const removeMember = safe(settings_members.removeMember)
export const renewInvite = safe(settings_members.renewInvite)
export const revokeInvite = safe(settings_members.revokeInvite)
// settings/notify/actions.ts
export const saveNotify = safe(settings_notify.saveNotify)
export const makeInbox = safe(settings_notify.makeInbox)
