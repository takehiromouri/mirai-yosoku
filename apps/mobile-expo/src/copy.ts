export const errorCopyByCode: Record<string, string> = {
  AGE_GATE_FAILED: '年齢確認に失敗しました。18歳以上のみ利用できます。',
  PHONE_NOT_VERIFIED: '電話番号認証が必要です。',
  PHONE_COUNTRY_NOT_SUPPORTED: '電話番号は日本の+81形式のみ対応しています。',
  PHONE_VERIFICATION_NOT_FOUND: '認証リクエストが見つかりません。再度OTP送信からお試しください。',
  INSUFFICIENT_BALANCE: 'ポイントが不足しています。',
  POINTS_DEBT_PRESENT: '未処理のポイント負債があります。',
  POSITION_SIDE_CONFLICT: '同一マーケットでは片側ポジションのみ保有できます。',
  TRADING_CLOSED: 'このマーケットの取引は終了しています。',
  SLIPPAGE_EXCEEDED: '価格変動により約定できませんでした。再見積りしてください。',
  MARKET_NOT_FOUND: '対象のマーケットが見つかりませんでした。',
  INSUFFICIENT_SHARES: '保有株数が不足しているため売却できません。',
  RATE_LIMITED: '操作が多すぎます。少し待ってから再試行してください。',
  INITIAL_GRANT_NOT_ELIGIBLE_DEVICE: 'この端末では初回付与対象外です。',
  INITIAL_GRANT_DEVICE_ID_REQUIRED: '初回付与には端末IDが必要です。',
  VALIDATION_FAILED: '入力内容を確認してください。',
  UNAUTHENTICATED: 'セッションが切れました。再ログインしてください。'
};

export const grantCopyByCode: Record<string, string> = {
  APPLIED: '初回ポイントを付与しました。',
  INITIAL_GRANT_NOT_ELIGIBLE_DEVICE: '端末条件により初回付与は適用されません。',
  INITIAL_GRANT_DEVICE_ID_REQUIRED: '端末IDが未設定のため初回付与は保留されました。',
  INITIAL_GRANT_ALREADY_APPLIED_USER: 'このアカウントでは初回付与済みです。'
};

export function mapErrorMessage(code: string | undefined, fallback: string) {
  if (!code) {
    return fallback;
  }
  return errorCopyByCode[code] ?? fallback;
}
