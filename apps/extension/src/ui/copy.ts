import type { FailureCode, Kind } from '@lovconf/contracts';

import type { DialogModel, GateUI, UserChoice } from '../ports';

export const categoryLabels: Readonly<Record<Kind, string>> = {
  API_TOKEN: 'Токены API',
  PRIVATE_KEY: 'Закрытые ключи',
  PASSWORD: 'Пароли',
  EMAIL: 'Адреса электронной почты',
  PHONE: 'Номера телефонов',
  INN: 'ИНН',
  PASSPORT_RU: 'Паспортные данные',
  INTERNAL_HOST: 'Внутренние адреса',
};

export const failureDescriptions: Readonly<Record<FailureCode, string>> = {
  INPUT_LIMIT: 'Запрос превышает лимит проверки. Сократите текст и повторите попытку.',
  INVALID_SPAN: 'Не удалось определить границы чувствительных данных. Проверьте текст вручную.',
  INVALID_POLICY: 'Правила проверки недоступны или содержат ошибку.',
  DETECTOR_ERROR: 'Проверку текста не удалось завершить. Повторите попытку.',
  MASK_ERROR: 'Не удалось применить замену. Проверьте текст в поле ввода.',
  UNSAFE_MASK: 'Автоматическая замена не прошла проверку. Удалите чувствительные данные вручную.',
  STALE: 'Текст или правила проверки изменились. Повторите попытку отправки.',
  ADAPTER_UNAVAILABLE: 'Не удалось проверить актуальный текст в поле чата.',
  COMMIT_FAILED: 'Не удалось выполнить проверенную отправку. Проверьте состояние чата.',
};

interface DialogCopy {
  readonly title: string;
  readonly description: string;
  readonly cancelLabel: string;
  readonly proceed?: { readonly label: string; readonly choice: Exclude<UserChoice, 'CANCEL'> };
}

export const dialogCopy: Readonly<Record<DialogModel['action'], DialogCopy>> = {
  WARN: {
    title: 'Предупреждение ЛовКонф',
    description: 'В запросе найдены чувствительные данные. Подтвердите отправку проверенного текста или вернитесь к редактированию.',
    cancelLabel: 'Отмена',
    proceed: { label: 'Подтвердить отправку', choice: 'CONFIRM_WARN' },
  },
  MASK: {
    title: 'ЛовКонф предлагает замену',
    description: 'Заменённый текст появится в исходном поле чата. Проверьте его и нажмите отправку снова.',
    cancelLabel: 'Отмена',
    proceed: { label: 'Применить замену', choice: 'APPLY_MASK' },
  },
  BLOCK: {
    title: 'Отправка заблокирована',
    description: 'Правила проверки запрещают отправку. Удалите чувствительные данные из запроса и повторите попытку.',
    cancelLabel: 'Закрыть',
  },
};

export const statusLabels: Readonly<Record<Parameters<GateUI['setStatus']>[0], string>> = {
  READY: import.meta.env.LOVCONF_NER_ENABLED === true
    ? 'ЛовКонф · экспериментальная проверка'
    : 'ЛовКонф готов к проверке',
  CHECKING: 'ЛовКонф проверяет запрос',
  DEGRADED: 'ЛовКонф: проверка отправки недоступна',
};
