import type {
  BrainFactCategory,
  BrainIdentity,
  BrainProfile,
  CalendarEvent,
  CalendarFeed,
  ChangeDataLocationResult,
  ContactInfo,
  EmailAccount,
  EmailAttachment,
  EmailBody,
  EmailMessage,
  EmailMetaPatch,
  EmailPriority,
  MailAppSettings,
  MailDataLocationInfo,
  MailFolder,
  MailRule,
  MailSecurityMode,
  MailSignature,
  MailStorageStats,
  QuickStep,
  RepairDbResult,
  TodoItem,
  UpdateAccountInput,
} from '../../shared/types'
import { SQLiteMailStorage } from './sqlite-storage'

// ponytail: shared storage singleton avoids file overwrite races across IPC and Orchestrator
export class AsyncMailStorage {
  public storage: SQLiteMailStorage

  constructor(storageInstance?: SQLiteMailStorage, customPath?: string) {
    this.storage = storageInstance || new SQLiteMailStorage(customPath)
  }

  async getAccounts(): Promise<EmailAccount[]> {
    return this.storage.getAccounts()
  }

  async addAccount(account: {
    email: string
    name: string
    username?: string
    provider: 'google' | 'microsoft' | 'custom_imap'
    imapHost?: string
    imapPort?: number
    incomingSecurity?: MailSecurityMode
    smtpHost?: string
    smtpPort?: number
    smtpSecurity?: MailSecurityMode
    smtpUsername?: string
    allowSelfSignedCert?: boolean
    imapRootPath?: string
    pop3LeaveOnServer?: boolean
    pop3DeleteAfterDays?: number
    syncIntervalMinutes?: number
    incomingProtocol?: 'imap' | 'pop3'
    password?: string
  }): Promise<EmailAccount> {
    return this.storage.addAccount(account)
  }

  async updateAccount(accountId: string, patch: UpdateAccountInput): Promise<EmailAccount | null> {
    return this.storage.updateAccount(accountId, patch)
  }

  async removeAccount(accountId: string): Promise<boolean> {
    return this.storage.removeAccount(accountId)
  }

  async setPrimaryAccount(accountId: string): Promise<boolean> {
    return this.storage.setPrimaryAccount(accountId)
  }

  async getFolders(accountId?: string): Promise<MailFolder[]> {
    return this.storage.getFolders(accountId || 'acc_primary')
  }

  async getEmails(folderId: string, category?: 'focused' | 'other'): Promise<EmailMessage[]> {
    return this.storage.getEmails(folderId, category)
  }

  async getEmailBody(emailId: string): Promise<EmailBody | null> {
    return this.storage.getEmailBody(emailId)
  }

  async markRead(emailId: string, isRead: boolean): Promise<void> {
    this.storage.markRead(emailId, isRead)
  }

  async toggleStarred(emailId: string): Promise<boolean> {
    return this.storage.toggleStarred(emailId)
  }

  async updateEmailMeta(emailId: string, patch: EmailMetaPatch): Promise<EmailMessage | null> {
    return this.storage.updateEmailMeta(emailId, patch)
  }

  async requeueFailedSend(emailId: string): Promise<boolean> {
    return this.storage.requeueFailedSend(emailId)
  }

  async deleteEmail(emailId: string): Promise<void> {
    this.storage.deleteEmail(emailId)
  }

  async archiveEmail(emailId: string): Promise<void> {
    this.storage.archiveEmail(emailId)
  }

  async moveEmail(
    emailId: string,
    targetFolderId: string,
    targetAccountId?: string,
  ): Promise<boolean> {
    return this.storage.moveEmail(emailId, targetFolderId, targetAccountId)
  }

  async restoreEmail(emailId: string): Promise<{ success: boolean; restoredFolderId?: string }> {
    return this.storage.restoreEmail(emailId)
  }

  async sendEmail(draft: {
    accountId: string
    draftId?: string
    to: string[]
    cc?: string[]
    bcc?: string[]
    subject: string
    bodyHtml: string
    attachments?: EmailAttachment[]
    priority?: EmailPriority
    requestReadReceipt?: boolean
    scheduledAtIso?: string
    mentions?: string[]
    sourceEmailId?: string
    sourceAction?: 'reply' | 'replyAll' | 'forward'
  }): Promise<{ success: boolean; emailId?: string; scheduled?: boolean }> {
    return this.storage.sendEmail(draft)
  }

  async saveDraft(draft: {
    draftId?: string
    accountId: string
    to: string[]
    cc?: string[]
    bcc?: string[]
    subject: string
    bodyHtml: string
    attachments?: EmailAttachment[]
    priority?: EmailPriority
    requestReadReceipt?: boolean
    scheduledAtIso?: string
  }): Promise<EmailMessage> {
    return this.storage.saveDraft(draft)
  }

  async deleteDraft(draftId: string): Promise<boolean> {
    return this.storage.deleteDraft(draftId)
  }

  async cancelScheduledSend(emailId: string) {
    return this.storage.cancelScheduledSend(emailId)
  }

  async snoozeEmail(emailId: string, snoozeUntilIso: string | null): Promise<EmailMessage | null> {
    return this.storage.snoozeEmail(emailId, snoozeUntilIso)
  }

  async getEmailSource(emailId: string) {
    return this.storage.getEmailSource(emailId)
  }

  async createFolder(accountId: string, name: string): Promise<MailFolder> {
    return this.storage.createFolder(accountId, name)
  }

  async renameFolder(folderId: string, name: string): Promise<MailFolder | null> {
    return this.storage.renameFolder(folderId, name)
  }

  async deleteFolder(folderId: string): Promise<boolean> {
    return this.storage.deleteFolder(folderId)
  }

  async markAllRead(folderId: string): Promise<number> {
    return this.storage.markAllRead(folderId)
  }

  async emptyFolder(folderId: string): Promise<number> {
    return this.storage.emptyFolder(folderId)
  }

  async getMailSettings(): Promise<MailAppSettings> {
    return this.storage.getMailSettings()
  }

  async updateMailSettings(patch: Partial<MailAppSettings>): Promise<MailAppSettings> {
    return this.storage.updateMailSettings(patch)
  }

  async getSignatures(): Promise<MailSignature[]> {
    return this.storage.getSignatures()
  }

  async upsertSignature(sig: {
    id?: string
    name: string
    accountId?: string
    html: string
  }): Promise<MailSignature> {
    return this.storage.upsertSignature(sig)
  }

  async deleteSignature(signatureId: string): Promise<boolean> {
    return this.storage.deleteSignature(signatureId)
  }

  async getBlockedSenders(): Promise<string[]> {
    return this.storage.getBlockedSenders()
  }

  async addBlockedSender(pattern: string): Promise<string[]> {
    return this.storage.addBlockedSender(pattern)
  }

  async removeBlockedSender(pattern: string): Promise<string[]> {
    return this.storage.removeBlockedSender(pattern)
  }

  async getMailRules(): Promise<MailRule[]> {
    return this.storage.getMailRules()
  }

  async upsertMailRule(rule: Omit<MailRule, 'id'> & { id?: string }): Promise<MailRule> {
    return this.storage.upsertMailRule(rule)
  }

  async deleteMailRule(ruleId: string): Promise<boolean> {
    return this.storage.deleteMailRule(ruleId)
  }

  async runMailRules(accountId?: string): Promise<{ matchedCount: number }> {
    return this.storage.runMailRules(accountId)
  }

  async getQuickSteps(): Promise<QuickStep[]> {
    return this.storage.getQuickSteps()
  }

  async upsertQuickStep(step: Omit<QuickStep, 'id'> & { id?: string }): Promise<QuickStep> {
    return this.storage.upsertQuickStep(step)
  }

  async deleteQuickStep(stepId: string): Promise<boolean> {
    return this.storage.deleteQuickStep(stepId)
  }

  async runQuickStep(stepId: string, emailId: string) {
    return this.storage.runQuickStep(stepId, emailId)
  }

  async getBrainProfile(accountId: string): Promise<BrainProfile | null> {
    return this.storage.getBrainProfile(accountId)
  }

  async analyzeBrain(accountId: string): Promise<BrainProfile | null> {
    return this.storage.analyzeBrain(accountId)
  }

  async upsertBrainFact(
    accountId: string,
    fact: { id?: string; category: BrainFactCategory; text: string; source?: 'manual' | 'ai' | 'auto' },
  ): Promise<BrainProfile | null> {
    return this.storage.upsertBrainFact(accountId, fact)
  }

  async deleteBrainFact(accountId: string, factId: string): Promise<BrainProfile | null> {
    return this.storage.deleteBrainFact(accountId, factId)
  }

  async updateBrainIdentity(
    accountId: string,
    patch: Partial<BrainIdentity>,
  ): Promise<BrainProfile | null> {
    return this.storage.updateBrainIdentity(accountId, patch)
  }

  async getCalendarEvents(accountId?: string): Promise<CalendarEvent[]> {
    return this.storage.getCalendarEvents(accountId)
  }

  async upsertCalendarEvent(
    event: Partial<CalendarEvent> & { title: string; startIso: string; endIso: string },
  ): Promise<CalendarEvent> {
    return this.storage.upsertCalendarEvent(event)
  }

  async deleteCalendarEvent(eventId: string): Promise<boolean> {
    return this.storage.deleteCalendarEvent(eventId)
  }

  async getCalendarFeeds(): Promise<CalendarFeed[]> {
    return this.storage.getCalendarFeeds()
  }

  async removeCalendarFeed(feedId: string): Promise<boolean> {
    return this.storage.removeCalendarFeed(feedId)
  }

  async importIcsText(
    icsText: string,
    meta?: { accountId?: string; feedId?: string; sourceEmailId?: string; calendarName?: string },
  ): Promise<CalendarEvent[]> {
    return this.storage.importIcsText(icsText, meta)
  }

  async getTodos(accountId?: string): Promise<TodoItem[]> {
    return this.storage.getTodos(accountId)
  }

  async upsertTodo(todo: Partial<TodoItem> & { title: string }): Promise<TodoItem> {
    return this.storage.upsertTodo(todo)
  }

  async deleteTodo(todoId: string): Promise<boolean> {
    return this.storage.deleteTodo(todoId)
  }

  async getContacts(accountId?: string): Promise<ContactInfo[]> {
    return this.storage.getContacts(accountId)
  }

  async upsertContact(contact: Partial<ContactInfo> & { email: string; name: string }): Promise<ContactInfo> {
    return this.storage.upsertContact(contact)
  }

  async setFolderFavorite(folderId: string, isFavorite: boolean): Promise<MailFolder | null> {
    return this.storage.setFolderFavorite(folderId, isFavorite)
  }

  async removeEmailAttachment(emailId: string, attachmentId: string): Promise<EmailMessage | null> {
    return this.storage.removeEmailAttachment(emailId, attachmentId)
  }

  async markReadReceiptSent(emailId: string): Promise<EmailMessage | null> {
    return this.storage.markReadReceiptSent(emailId)
  }

  async setMeetingRsvpStatus(
    emailId: string,
    status: 'accepted' | 'tentative' | 'declined' | 'proposed',
  ): Promise<EmailMessage | null> {
    return this.storage.setMeetingRsvpStatus(emailId, status)
  }

  async deleteContact(contactId: string): Promise<boolean> {
    return this.storage.deleteContact(contactId)
  }

  async sanitizeMailboxExchangeData(accountId?: string) {
    return this.storage.sanitizeMailboxExchangeData(accountId)
  }

  async getAccountEmailsWithBodies(accountId: string) {
    return this.storage.getAccountEmailsWithBodies(accountId)
  }

  // --- Batch 2.1: FTS5, Disk Attachments, Storage Stats, Maintenance & Subscriptions ---

  hydrateAttachment(att: EmailAttachment): EmailAttachment {
    return this.storage.hydrateAttachment(att)
  }

  async searchFullText(query: string, accountId?: string, folderId?: string): Promise<EmailMessage[]> {
    return this.storage.searchFullText(query, accountId, folderId)
  }

  async getStorageStats(): Promise<MailStorageStats> {
    return this.storage.getStorageStats()
  }

  async repairAndCompactDb(): Promise<RepairDbResult> {
    return this.storage.repairAndCompactDb()
  }

  async emptyLocalCache(accountId?: string): Promise<{ clearedEmails: number; freedBytes: number }> {
    const res = this.storage.emptyLocalCache(accountId)
    return { clearedEmails: res.clearedEmails, freedBytes: res.freedBytes }
  }

  async subscribeFolder(folderId: string, subscribed: boolean): Promise<boolean> {
    return Boolean(this.storage.subscribeFolder(folderId, subscribed))
  }

  async getDataLocationInfo(): Promise<MailDataLocationInfo> {
    return this.storage.getDataLocationInfo()
  }

  async relocateDataDir(
    targetDir: string,
    mode: 'migrate' | 'attach' = 'migrate',
  ): Promise<ChangeDataLocationResult> {
    return this.storage.relocateDataDir(targetDir, mode)
  }

  async resetDataLocation(
    mode: 'migrate' | 'attach' = 'migrate',
  ): Promise<ChangeDataLocationResult> {
    return this.storage.resetDataLocation(mode)
  }

  // Batch 2.3
  async getCalendarEventById(eventId: string) {
    return this.storage.getCalendarEventById(eventId)
  }

  async updateCalendarEventAttendeeStatus(
    uid: string,
    attendeeEmail: string,
    status: 'accepted' | 'tentative' | 'declined' | 'needs_action',
  ) {
    return this.storage.updateCalendarEventAttendeeStatus(uid, attendeeEmail, status)
  }

  async snoozeOrDismissReminder(
    eventId: string,
    action: 'snooze' | 'dismiss',
    snoozeMinutes?: number,
  ) {
    return this.storage.snoozeOrDismissReminder(eventId, action, snoozeMinutes)
  }

  async getContactGroups(accountId?: string) {
    return this.storage.getContactGroups(accountId)
  }

  async upsertContactGroup(group: any) {
    return this.storage.upsertContactGroup(group)
  }

  async deleteContactGroup(groupId: string) {
    return this.storage.deleteContactGroup(groupId)
  }

  async mergeDuplicateContacts(keepId: string, mergeIds: string[]) {
    return this.storage.mergeDuplicateContacts(keepId, mergeIds)
  }

  async getContactHistory(email: string) {
    return this.storage.getContactHistory(email)
  }

  async getTotalUnreadCount(): Promise<number> {
    return this.storage.getTotalUnreadCount()
  }

  // Batch 2.4: Smart Folders, Mute/CleanUp/Sweep, Notes
  async getSmartFolders() {
    return this.storage.getSmartFolders()
  }

  async upsertSmartFolder(folder: any) {
    return this.storage.upsertSmartFolder(folder)
  }

  async deleteSmartFolder(id: string) {
    return this.storage.deleteSmartFolder(id)
  }

  async muteThread(emailId: string, muted: boolean) {
    return this.storage.muteThread(emailId, muted)
  }

  async cleanUpThread(emailId: string) {
    return this.storage.cleanUpThread(emailId)
  }

  async sweepSender(
    senderEmail: string,
    mode: 'move_all' | 'keep_latest' | 'delete_older_10d',
    targetFolderId?: string,
  ) {
    return this.storage.sweepSender(senderEmail, mode, targetFolderId)
  }

  async getNotes(accountId?: string) {
    return this.storage.getNotes(accountId)
  }

  async upsertNote(note: any) {
    return this.storage.upsertNote(note)
  }

  async deleteNote(id: string) {
    return this.storage.deleteNote(id)
  }
}
