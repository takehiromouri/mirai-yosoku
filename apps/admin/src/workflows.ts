export interface AdminWorkflowStep {
  step: string;
  requiresReason: boolean;
}

export const adminMinimumCapabilities = {
  candidateReview: true,
  marketPublish: true,
  marketResolve: true,
  marketVoid: true,
  marketCorrect: true,
  userLookup: true,
  balanceAdjustment: true
};

export const resolveWorkflow: AdminWorkflowStep[] = [
  { step: 'select_winning_option', requiresReason: false },
  { step: 'attach_allowlisted_evidence', requiresReason: false },
  { step: 'submit_with_reason', requiresReason: true }
];

export const voidWorkflow: AdminWorkflowStep[] = [
  { step: 'confirm_void_impact', requiresReason: false },
  { step: 'submit_void_reason', requiresReason: true }
];

export const correctionWorkflow: AdminWorkflowStep[] = [
  { step: 'select_correct_option', requiresReason: false },
  { step: 'attach_new_evidence', requiresReason: false },
  { step: 'submit_correction_reason', requiresReason: true }
];

export const balanceAdjustmentWorkflow: AdminWorkflowStep[] = [
  { step: 'locate_user', requiresReason: false },
  { step: 'enter_adjustment_amount', requiresReason: false },
  { step: 'enter_reason_and_incident', requiresReason: true }
];
