import { Router } from 'express'
import { aiRouter } from './ai'
import { aiGenerateRouter } from './aiGenerate'
import { adminAiRouter } from './admin/ai'
import { adminAiTasksRouter } from './admin/aiTasks'
import { adminAiTemplatesRouter } from './admin/aiTemplates'
import { adminAuditLogRouter } from './admin/auditLogs'
import { adminAuditRouter } from './admin/audits'
import { adminAuthRouter } from './admin/auth'
import { adminDemandRouter } from './admin/demands'
import { adminFeedbackRouter } from './admin/feedback'
import { adminMenuRouter } from './admin/menus'
import { adminPointRouter } from './admin/points'
import { adminPortfolioRouter } from './admin/portfolios'
import { adminReportRouter } from './admin/reports'
import { adminServiceOrderRouter } from './admin/serviceOrders'
import { adminStatsRouter } from './admin/stats'
import { adminUserRouter } from './admin/users'
import { artistRouter } from './artist'
import { authRouter } from './auth'
import { customerRouter } from './customer'
import { demandRouter } from './demand'
import { creditRouter } from './credit'
import { eventRouter } from './events'
import { feedbackRouter } from './feedback'
import { healthRouter } from './health'
import { notificationRouter } from './notification'
import { portfolioRouter } from './portfolio'
import { pointsRouter } from './points'
import { reportRouter } from './report'
import { reviewRouter } from './review'
import { scheduleRouter } from './schedule'
import { searchRouter } from './search'
import { serviceOrderRouter } from './serviceOrder'
import { subscriptionRouter } from './subscription'
import { wechatCallbackRouter } from './wechat'
import { fileRouter } from './upload'

/** /api 路由汇总：后续按附录 B 逐个挂载 schedule / order 等子路由 */
export const apiRouter = Router()

apiRouter.use(healthRouter)
apiRouter.use(authRouter)
apiRouter.use(aiRouter)
apiRouter.use(aiGenerateRouter)
apiRouter.use(adminAuthRouter)
apiRouter.use(adminAiRouter)
apiRouter.use(adminAiTemplatesRouter)
apiRouter.use(adminAiTasksRouter)
apiRouter.use(adminAuditRouter)
apiRouter.use(adminUserRouter)
apiRouter.use(adminPointRouter)
apiRouter.use(adminDemandRouter)
apiRouter.use(adminServiceOrderRouter)
apiRouter.use(adminPortfolioRouter)
apiRouter.use(adminReportRouter)
apiRouter.use(adminFeedbackRouter)
apiRouter.use(adminMenuRouter)
apiRouter.use(adminAuditLogRouter)
apiRouter.use(adminStatsRouter)
apiRouter.use(artistRouter)
apiRouter.use(portfolioRouter)
apiRouter.use(scheduleRouter)
apiRouter.use(customerRouter)
apiRouter.use(demandRouter)
apiRouter.use(serviceOrderRouter)
apiRouter.use(reviewRouter)
apiRouter.use(creditRouter)
apiRouter.use(pointsRouter)
apiRouter.use(subscriptionRouter)
apiRouter.use(notificationRouter)
apiRouter.use(searchRouter)
apiRouter.use(reportRouter)
apiRouter.use(feedbackRouter)
apiRouter.use(eventRouter)
apiRouter.use(wechatCallbackRouter)
apiRouter.use(fileRouter)
