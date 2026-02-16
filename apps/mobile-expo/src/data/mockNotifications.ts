import type { NotificationListResponse } from '../types';

function minutesAgo(n: number): string {
  return new Date(Date.now() - n * 60_000).toISOString();
}

function hoursAgo(n: number): string {
  return new Date(Date.now() - n * 3_600_000).toISOString();
}

function daysAgo(n: number): string {
  return new Date(Date.now() - n * 86_400_000).toISOString();
}

const MOCK_ITEMS: NotificationListResponse['items'] = [
  {
    id: 'n1',
    type: 'trade_result',
    title: '予想が的中しました！',
    body: '「日経平均 40,000円超え」で+120ptを獲得しました。',
    read: false,
    created_at: minutesAgo(3),
    target_market_id: 'market-001',
  },
  {
    id: 'n2',
    type: 'market_closing',
    title: 'まもなく締切',
    body: '「次期首相は誰？」の予想受付が残り1時間です。',
    read: false,
    created_at: minutesAgo(25),
    target_market_id: 'market-002',
  },
  {
    id: 'n3',
    type: 'points_received',
    title: 'ポイント付与',
    body: 'ログインボーナスとして2ptが付与されました。',
    read: false,
    created_at: hoursAgo(1),
  },
  {
    id: 'n4',
    type: 'system',
    title: 'メンテナンスのお知らせ',
    body: '2月20日 02:00〜04:00にシステムメンテナンスを実施します。',
    read: true,
    created_at: hoursAgo(5),
  },
  {
    id: 'n5',
    type: 'trade_result',
    title: '予想結果が確定しました',
    body: '「WBC優勝国予想」の結果が確定しました。詳細を確認してください。',
    read: true,
    created_at: daysAgo(1),
    target_market_id: 'market-003',
  },
  {
    id: 'n6',
    type: 'points_received',
    title: '友達招待ボーナス',
    body: '友達がミライ予測に参加しました！400ptを獲得しました。',
    read: true,
    created_at: daysAgo(2),
  },
  {
    id: 'n7',
    type: 'market_closing',
    title: '新しいマーケットが公開されました',
    body: '「2026年MLB日本人HR王は？」が公開されました。',
    read: true,
    created_at: daysAgo(3),
    target_market_id: 'market-004',
  },
  {
    id: 'n8',
    type: 'system',
    title: 'アプリアップデートのお知らせ',
    body: '新機能「ランキング」が追加されました。マイページからご確認ください。',
    read: true,
    created_at: daysAgo(5),
  },
];

export async function fetchNotifications(): Promise<NotificationListResponse> {
  // Simulate network delay
  await new Promise((resolve) => setTimeout(resolve, 600));
  return {
    items: MOCK_ITEMS,
    next_cursor: null,
    request_id: 'mock-notif-001',
  };
}
