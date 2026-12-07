import {
  addToHistory,
  BACK_TO_DRAFT,
  createFilterHistoryStore,
  FILTER_HISTORY_KEY,
  FILTER_HISTORY_SIZE,
  type HistoryNav,
  type HistoryStorage,
  parseFilterHistory,
  stepHistory,
} from '../docs/.vitepress/theme/filter-history';

function memoryStorage(initial: Record<string, string> = {}): HistoryStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe('adding to the filter history', () => {
  test('the newest entry comes first', () => {
    expect(addToHistory(addToHistory([], 'Queue'), 'Bucket')).toEqual(['Bucket', 'Queue']);
  });

  test('a repeat, case ignored, leaves one entry with the newest spelling, at the front', () => {
    expect(addToHistory(['Bucket', 'Queue'], 'queue')).toEqual(['queue', 'Bucket']);
  });

  test('a text shorter than an active filter, blank or only spaces is not added; text is trimmed', () => {
    expect(addToHistory(['Queue'], 'Q')).toEqual(['Queue']);
    expect(addToHistory(['Queue'], '')).toEqual(['Queue']);
    expect(addToHistory(['Queue'], '     ')).toEqual(['Queue']);
    expect(addToHistory(['Queue'], ' Q ')).toEqual(['Queue']);
    expect(addToHistory([], '  Bucket  ')).toEqual(['Bucket']);
  });

  test('the 21st entry removes the oldest; the list never holds more than 20', () => {
    let history: string[] = [];
    for (let i = 1; i <= FILTER_HISTORY_SIZE + 1; i++) {
      history = addToHistory(history, `Name${i}`);
    }
    expect(FILTER_HISTORY_SIZE).toBe(20);
    expect(history).toHaveLength(20);
    expect(history[0]).toBe('Name21');
    expect(history).not.toContain('Name1');
  });

  test('a recalled entry with more text is a new entry; the recalled one stays', () => {
    expect(addToHistory(['Queue'], 'QueuePolicy')).toEqual(['QueuePolicy', 'Queue']);
  });
});

describe('reading the stored filter history', () => {
  test('a missing key, bad JSON or a value that is not an array gives an empty list', () => {
    for (const raw of [null, undefined, '', '{', 'null', '{}', '"Queue"', '3']) {
      expect(parseFilterHistory(raw)).toEqual([]);
    }
  });

  test('items that are not strings, or not active filters, are dropped; repeats and extras too', () => {
    expect(parseFilterHistory('["Queue", 3, null, "Q", " ", {"a":1}, "Bucket", "queue"]')).toEqual(['Queue', 'Bucket']);
    const many = JSON.stringify(Array.from({ length: 30 }, (_, i) => `Name${i}`));
    expect(parseFilterHistory(many)).toHaveLength(20);
  });
});

describe('Up and Down through the filter history', () => {
  const history = ['Bucket', 'Queue'];

  test('the first Up keeps the live text as the draft and shows the newest entry', () => {
    const step = stepHistory(history, undefined, 'Que', 'up');
    expect(step?.text).toBe('Bucket');
    expect(step?.nav).toEqual({ entries: history, index: 0, draft: 'Que' });
    expect(step?.announcement).toBe('Bucket, 1 of 2');
  });

  test('Up walks to older entries and stops at the oldest, without wrapping', () => {
    const first = stepHistory(history, undefined, '', 'up')!;
    const second = stepHistory(history, first.nav, first.text, 'up')!;
    expect(second.text).toBe('Queue');
    expect(second.announcement).toBe('Queue, 2 of 2');
    expect(stepHistory(history, second.nav, second.text, 'up')).toBeUndefined();
  });

  test('Down walks back and, from the newest, returns the draft', () => {
    const nav: HistoryNav = { entries: history, index: 1, draft: 'Que' };
    const newer = stepHistory(history, nav, 'Queue', 'down')!;
    expect(newer.text).toBe('Bucket');
    const back = stepHistory(history, newer.nav, newer.text, 'down')!;
    expect(back).toEqual({ text: 'Que', nav: undefined, announcement: BACK_TO_DRAFT });
  });

  test('Down from the newest with no draft empties the box', () => {
    const first = stepHistory(history, undefined, '', 'up')!;
    expect(stepHistory(history, first.nav, first.text, 'down')).toEqual({
      text: '',
      nav: undefined,
      announcement: BACK_TO_DRAFT,
    });
  });

  test('Down on live text and Up with no history change nothing', () => {
    expect(stepHistory(history, undefined, 'Que', 'down')).toBeUndefined();
    expect(stepHistory([], undefined, 'Que', 'up')).toBeUndefined();
  });

  test('a draft equal to the newest entry is skipped, so the same text never shows twice in a row', () => {
    const step = stepHistory(history, undefined, 'bucket', 'up')!;
    expect(step.text).toBe('Queue');
    expect(step.announcement).toBe('Queue, 1 of 1');
    expect(stepHistory(['Bucket'], undefined, 'Bucket', 'up')).toBeUndefined();
  });

  test('after a recall ends, the next Up starts from the newest entry again', () => {
    const first = stepHistory(history, undefined, '', 'up')!;
    const second = stepHistory(history, first.nav, first.text, 'up')!;
    expect(second.text).toBe('Queue');
    // Typing ends the recall: the box is back on live text, with no position kept.
    const again = stepHistory(history, undefined, 'QueueP', 'up')!;
    expect(again.text).toBe('Bucket');
    expect(again.nav?.draft).toBe('QueueP');
  });
});

describe('the filter history store', () => {
  test('records to storage at once, newest first, under its key', () => {
    const storage = memoryStorage();
    const store = createFilterHistoryStore(() => storage);
    store.record('Queue');
    store.record('Bucket');
    expect(JSON.parse(storage.data[FILTER_HISTORY_KEY])).toEqual(['Bucket', 'Queue']);
    expect(FILTER_HISTORY_KEY).toBe('cdk-docs-explorer-filter-history');
  });

  test('reads storage again, so another tab’s additions are seen', () => {
    const storage = memoryStorage();
    const store = createFilterHistoryStore(() => storage);
    expect(store.read()).toEqual([]);
    storage.setItem(FILTER_HISTORY_KEY, '["Topic"]');
    expect(store.read()).toEqual(['Topic']);
  });

  test('with no localStorage, adding and recalling still work in memory', () => {
    const store = createFilterHistoryStore(() => undefined);
    store.record('Queue');
    store.record('Bucket');
    expect(store.read()).toEqual(['Bucket', 'Queue']);
  });

  test('storage that throws on read or write falls back to memory without throwing', () => {
    const blocked = createFilterHistoryStore(() => {
      throw new Error('SecurityError');
    });
    expect(() => blocked.record('Queue')).not.toThrow();
    expect(blocked.read()).toEqual(['Queue']);

    const full: HistoryStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const store = createFilterHistoryStore(() => full);
    store.record('Queue');
    store.record('Bucket');
    expect(store.read()).toEqual(['Bucket', 'Queue']);
  });
});
