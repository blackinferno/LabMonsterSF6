/* Lab Monster combo list split 1/4: i18n/notation/table core. Load order core>calc>ui>tree; shared global scope like replay split. */
  const STORAGE_KEY_BASE = 'sf6_combo_table_v3';
  const LEGACY_STORAGE_KEY = 'sf6_combo_table_v2';
  const UI_PREFS_KEY = 'sf6_combo_ui_prefs_v1';
  const KEYMAP_KEY = 'sf6_combo_keymap_v1';
  const SHORTCUT_KEY = 'sf6_combo_shortcuts_v1';
  const XLSX_IMPORT_MAPS_KEY = 'lm_xlsx_import_maps_v1';
  const NOTATION_UNKNOWN_RULES_KEY = 'sf6_notation_unknown_rules_v1';
  const UI_LAYOUT_MODES = new Set(['legacy', 'desktop']);
  const COMBO_CHARACTER_KEY = 'lm_combo_selected_char_v1';
  const COMBO_CONTROL_MODE_KEY = 'lm_combo_control_mode_v1';
  const NOTATION_DISPLAY_STYLES = new Set(['default']);
  const UNSELECTED_STORAGE_SLUG = '__unselected__';
  const STORAGE_DRAFT_KEY_BASE = 'sf6_combo_table_draft_v1';
  const STORAGE_BACKUP_KEY_BASE = 'sf6_combo_table_backup_short_v1';
  const STORAGE_BACKUP_LONG_KEY_BASE = 'sf6_combo_table_backup_long_v1';
  const STORAGE_BACKUP_IMPORT_KEY_BASE = 'sf6_combo_table_backup_import_v1';
  const STORAGE_META_KEY_BASE = 'sf6_combo_table_meta_v1';
  const SAMPLE_SUPPRESS_KEY_BASE = 'lm_sample_suppressed_v1';
  const SAMPLE_SUPPRESS_GLOBAL_KEY = 'lm_sample_suppressed_global_v1';
  const AUTOSAVE_DELAY_MS = 1200;
  const SHORT_BACKUP_INTERVAL_MS = 90 * 1000;
  const LONG_BACKUP_INTERVAL_MS = 10 * 60 * 1000;
  const XLSX_MAP_BASIC_FIELDS = [
    'command',
    'combo_notes',
    'control_mode',
    'position',
    'distance',
    'damage_normal',
    'drive_req',
    'drive_delta',
    'sa_req',
    'sa_delta',
    'frame_adv',
  ];

  const DEFAULT_KEYMAP = {
    '4(タメ)': 'q',
    '2(タメ)': 'w',
    '360': 'e',
    LP: 'y',
    MP: 'u',
    HP: 'i',
    P: 'o',
    '投げ': 't',
    ' - ': '-',
    LK: 'h',
    MK: 'j',
    HK: 'k',
    K: 'l',
    'Any': 'a',
    'DP': 'P',
    'DI': 'I',
    'DR': 'R',
    'CR': 'C',
    'Jump ': 'J',
    'Hold ': 'H',
    ' or ': 'O',
    ' > ': '>',
    ' >> ': '<',
    ' [] ': 'D',
    F: 'F',
    Hit: 'G',
    BOMB: 'B',
    '1': '1',
    '2': '2',
    '3': '3',
    '4': '4',
    '5': '5',
    '6': '6',
    '7': '7',
    '8': '8',
    '9': '9',
  };
  const buildModernMap = (classicMap = {}) => {
    const map = { ...classicMap };
    if (classicMap.LK) map.SP = classicMap.LK;
    if (classicMap.MK) map.Auto = classicMap.MK;
    ['P', 'K', 'HK', 'LK', 'MK', 'L', 'M', 'H'].forEach((key) => {
      delete map[key];
    });
    return map;
  };

  const DEFAULT_MODERN_KEYMAP = buildModernMap(DEFAULT_KEYMAP);
  const CLASSIC_ONLY_TOKEN_REGEX = /(?:\b(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K)\b|\d+(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K)\b)/i;
  const MODERN_ONLY_TOKEN_REGEX = /(?:\b(?:SP|Auto|[LMH]{1,3})\b|\d+(?:SP|Auto|[LMH]{1,3})\b)/i;

  const DEFAULT_PS5_KEYMAP = {
    LP: 'Square',
    MP: 'Triangle',
    HP: 'R1',
    P: 'L2+R1',
    LK: 'Cross',
    MK: 'Circle',
    HK: 'R2',
    K: 'L2+R2',
    '投げ': 'L2+R3',
    '7': '↑+←',
    '8': '↑',
    '9': '↑+→',
    '4': '←',
    '5': 'L3',
    '6': '→',
    '1': '↓+←',
    '2': '↓',
    '3': '↓+→',
    '4(タメ)': 'L2+←',
    '2(タメ)': 'L2+↓',
    '360': 'L2+L3',
    'Any': 'R3',
    'DP': 'L2+Square',
    'DI': 'L2+Triangle',
    'DR': 'L2+Cross',
    'CR': 'L2+Circle',
    'Jump': 'L2+↑',
    'Hold': 'L2+L1',
    'or': 'Share',
    '>': 'Touchpad',
    '>>': 'L2+Touchpad',
    '[]': 'L2+Share',
    '-': 'Options',
    'BOMB': 'L2+↑',
    'Hit': 'L2+→',
    'F': 'L2+Options',
  };

  const DEFAULT_XBOX_KEYMAP = {
    LP: 'X',
    MP: 'Y',
    HP: 'RB',
    P: 'LT+RB',
    LK: 'A',
    MK: 'B',
    HK: 'RT',
    K: 'LT+RT',
    '投げ': 'LT+RS',
    '7': '↑+←',
    '8': '↑',
    '9': '↑+→',
    '4': '←',
    '5': 'LS',
    '6': '→',
    '1': '↓+←',
    '2': '↓',
    '3': '↓+→',
    '4(タメ)': 'LT+←',
    '2(タメ)': 'LT+↓',
    '360': 'LT+LS',
    'Any': 'RS',
    'DP': 'LT+X',
    'DI': 'LT+Y',
    'DR': 'LT+A',
    'CR': 'LT+B',
    'Jump ': 'LT+↑',
    'Hold ': 'LT+LB',
    ' or ': 'View',
    ' > ': 'Share',
    ' >> ': 'LT+Share',
    ' [] ': 'LT+View',
    ' - ': 'Menu',
    'BOMB': 'LT+↑',
    'Hit': 'LT+→',
    'F': 'LT+Menu',
  };

  const DEFAULT_DINPUT_KEYMAP = {
    LP: 'B3',
    MP: 'B4',
    HP: 'B5',
    P: 'B6+B5',
    LK: 'B1',
    MK: 'B2',
    HK: 'B7',
    K: 'B6+B7',
    '投げ': 'B12',
    '7': '↑+←',
    '8': '↑',
    '9': '↑+→',
    '4': '←',
    '5': 'B8',
    '6': '→',
    '1': '↓+←',
    '2': '↓',
    '3': '↓+→',
    '4(タメ)': 'B6+←',
    '2(タメ)': 'B6+↓',
    '360': 'B6+B8',
    'Any': 'B11',
    'BOMB': 'B6+B1',
    'DI': 'B6+B4',
    'DR': 'B6+B2',
    'CR': 'B6+B3',
    'Jump ': 'B6+↑',
    'Hold ': 'B6+B12',
    ' or ': 'B13',
    ' > ': 'B9',
    ' >> ': 'B6+B9',
    ' [] ': 'B6+B9',
    ' - ': 'B10',
    'BOMB': 'B6+↑',
    'Hit': 'B6+→',
    'F': 'B6+B10',
  };

  const DEFAULT_KEYMAPS = {
    keyboard: { classic: { ...DEFAULT_KEYMAP }, modern: buildModernMap(DEFAULT_KEYMAP) },
    ps5: { classic: { ...DEFAULT_PS5_KEYMAP }, modern: buildModernMap(DEFAULT_PS5_KEYMAP) },
    xbox: { classic: { ...DEFAULT_XBOX_KEYMAP }, modern: buildModernMap(DEFAULT_XBOX_KEYMAP) },
    dinput: { classic: { ...DEFAULT_DINPUT_KEYMAP }, modern: buildModernMap(DEFAULT_DINPUT_KEYMAP) },
  };

  const COMBO_I18N = {
    jp: {
      rows: {
        frame_meter: 'フレームメーター',
        command: 'コマンド',
        buttons: 'ボタン',
        notes: '備考',
      },
      presets: {
        full: '全て',
        basic: '基本',
        simple: '簡易',
        custom: 'カスタム',
      },
      columns: {
        label: '列:',
      },
      filter: {
        field_search: 'フィールド検索',
        keyword: 'キーワード',
        field_spec: '指定検索:',
        command_first_hit: '初段',
        command_any: 'Any',
        range_title: '数値範囲',
        range_group_conditions: '条件',
        range_group_damage: 'ダメージ',
        range_group_damage_poison: 'ダメージ(毒)',
        range_group_damage_ca: 'CAダメージ',
        range_group_damage_poison_ca: 'ダメージ(毒/CA)',
        range_group_d_gauge: 'Dゲージ',
        range_group_sa_gauge: 'SAゲージ',
        range_group_other: 'その他',
        control: '操作方法',
        distance: '距離',
        position: '位置',
        counter: 'カウンター',
        bo: 'BO/スタン',
        vs: '対応キャラ',
        interrupt: '割込',
        safe_jump: '詐欺飛び',
        special: '特殊条件',
        sa: 'SA',
        version: 'Ver.',
        oki: '重ね',
        clear: 'クリア',
        apply: '適用',
        no_options: '該当なし',
      },
      ui: {
        quick_input: 'クイック入力',
        input: '入力',
        customize: '設定変更',
        create: '新規',
        duplicate: '複製',
        delete: '削除',
        context_duplicate: 'コンボを複製',
        context_delete: 'コンボを削除',
        context_copy_command: 'コマンド文字列をコピー',
        context_frame_meter_details: 'コンボ詳細',
        context_lock_auto: '自動項目を全てロック',
        context_unlock_auto: '自動項目を全てアンロック',
        context_copy_rows: '行をコピー',
        context_paste_rows: '貼り付け',
        context_insert_copied_below: 'コピーを下に挿入',
        context_delete_rows: '行を削除',
        context_insert_rows: '行を挿入',
        context_clear_rows: '値をクリア',
        context_open_in_tree: 'ツリーで開く',
        context_add_to_compare: '比較に追加',
        context_add_to_trial: 'コンボトライアルに追加',
        context_remove_from_trial: 'コンボトライアルから削除',
        compare_tray_label: '比較 ({n}/{max})',
        compare_open: '比較表示',
        compare_clear: 'リストをクリア',
        compare_title: 'コンボ比較',
        compare_close: '閉じる',
        compare_col_remove: '比較から外す',
        context_header_hide: '列を非表示',
        context_header_show: '列を表示',
        context_sort_asc: '昇順で並び替え',
        context_sort_desc: '降順で並び替え',
        context_clear_values: '値をクリア',
        context_convert_negative: '負の値に変換',
        layout_label: 'レイアウト:',
        layout_legacy: 'レガシー',
        layout_desktop: 'PC風',
        context_clear_filter: 'フィルターをクリア',
        context_filter_search: '検索',
        context_filter_select_all: '(すべて選択)',
        context_filter_blank: '(空白セル)',
        context_filter_numeric: '数値フィルター',
        context_filter_num_eq: '指定の値に等しい',
        context_filter_num_ne: '指定の値に等しくない',
        context_filter_num_gt: '指定の値より大きい',
        context_filter_num_gte: '指定の値以上',
        context_filter_num_lt: '指定の値より小さい',
        context_filter_num_lte: '指定の値以下',
        context_filter_num_between: '指定の範囲内',
        context_filter_num_v1: '値1',
        context_filter_num_v2: '値2',
        context_filter_ok: 'OK',
        context_filter_cancel: 'キャンセル',
        replace_title: '置換',
        replace_find: '検索文字列',
        replace_with: '置換後',
        replace_scope: '対象',
        replace_scope_selected: '選択行',
        replace_scope_all: '全コンボ',
        replace_apply: '置換',
        replace_close: '閉じる',
        replace_to_advanced: '詳細検索へ',
        dedupe: '重複削除',
        restore: '復元',
        rows_show_all: '全表示',
        rows_hide_all: '全非表示',
        auto_input_toggle: '自動入力',
        auto_input_overwrite_toggle: '上書き',
        notation_dict: '表記辞書',
        combo_details_title: 'コンボ詳細',
        combo_details_tags: 'タグ',
        combo_details_notes: '備考',
        combo_details_oki: '重ね',
        combo_details_extra_notes: '追加メモ',
        combo_details_url: 'URL',
        combo_details_head_this: 'このコンボ',
        combo_details_head_starter_avg: '始動平均',
        combo_details_head_rank: '順位',
        combo_details_head_top: 'トップ',
        combo_details_head_top_combo: 'トップ<br>コンボ',
        combo_details_head_spent_avg: 'Dゲージ消費平均',
        combo_details_head_rank_spent: '順位',
        combo_details_head_top_spent: 'トップ',
        combo_details_head_top_combo_spent: 'トップコンボ',
        combo_details_row_damage: 'ダメージ',
        combo_details_row_dgauge_damage: 'Dゲージダメージ',
        combo_details_row_dgauge_delta: 'Dゲージ増減',
        combo_details_row_dgauge_eff: 'Dゲージ効率',
        combo_details_row_sa_gain: 'SAゲージ増減',
        combo_details_row_carry: '運び',
        combo_details_row_frame_adv: 'フレーム差',
        combo_details_tip_this: 'このコンボの値',
        combo_details_tip_starter_avg: '同じ始動の平均',
        combo_details_tip_rank: '同じ始動の順位',
        combo_details_tip_top: '同じ始動の最大値',
        combo_details_tip_top_combo: '同じ始動の最大コンボ',
        combo_details_tip_spent_avg: '同じ始動+Dゲージ消費の平均',
        combo_details_tip_rank_spent: '同じ始動+Dゲージ消費の順位',
        combo_details_tip_top_spent: '同じ始動+Dゲージ消費の最大値',
        combo_details_tip_top_combo_spent: '同じ始動+Dゲージ消費の最大コンボ',
        notation_display_title: '表示記法',
        notation_display_default: 'LM',
        notation_display_stcr: 'st./cr.',
        notation_display_jp_words: '立/屈',
        notation_title: '表記辞書',
        notation_close: '閉じる',
        notation_desc: 'インポート/貼り付け時の表記ゆれを、LMトークンに自動変換します。',
        notation_hint_1: '例: 「弱昇竜」→「623LP」',
        notation_hint_2: '標準辞書は編集不可。必要な別名だけユーザー辞書に追加してください。',
        notation_hint_3: '変換はJSON/XLSXインポート時と、コマンド貼り付け時に自動で実行されます。',
        notation_existing_dict: '既存の辞書',
        notation_normalize_title: '正規化テスト',
        notation_normalize_desc: '入力すると自動で変換結果が更新されます。',
        notation_add: '追加/更新',
        notation_reset: '初期化',
        notation_export: '書き出し',
        notation_import: '読み込み',
        notation_test_preview: 'プレビュー',
        notation_test_original: '入力',
        notation_test_normalized: '正規化結果',
        notation_test_replacements: '置換',
        notation_test_unknown: '未認識',
        notation_table_alias: '別名',
        notation_table_lm: 'コマンド',
        notation_table_display: 'ボタン',
        notation_table_source: '種別',
        notation_table_enabled: '有効',
        notation_table_actions: '操作',
        notation_category_directional: '方向',
        notation_category_attack: '攻撃',
        notation_category_utility: 'ユーティリティ',
        notation_category_frequent: 'よく使うコマンド',
        notation_category_user: 'ユーザー追加',
        notation_source_default: '標準',
        notation_source_user: 'ユーザー',
        notation_action_edit: '編集',
        notation_action_delete: '削除',
        notation_input_alias: '別名 (例: 弱昇竜)',
        notation_input_lm: 'LM表記 (例: 623LP)',
        notation_display_lm: '表示対象LM (例: Jump)',
        notation_display_jp: '表示JP (例: J)',
        notation_display_en: '表示EN (例: j.)',
        notation_display_table_lm: 'LM',
        notation_display_table_jp: 'JP',
        notation_display_table_en: 'EN',
        notation_display_set: '表示上書き',
        notation_display_clear: '表示上書き削除',
        notation_display_edit: '表示編集',
        notation_map_title: '表記マッピング',
        notation_map_desc: 'User Notationを基準にLM表記とボタン表示を逆引きします(例: 屈強P -> 2HP)。',
        notation_map_buttons: 'Buttons',
        notation_map_lm: 'LM Notation',
        notation_map_user: 'User Notation',
        notation_map_apply: 'マッピングを保存',
        notation_import_preview_title: '既存コンボ表記プレビュー',
        notation_import_preview_desc: '現在のコンボ表記がLM正規化後にどう表示されるか確認できます。',
        notation_import_preview_idx: '#',
        notation_import_preview_input: '入力表記',
        notation_import_preview_canonical: 'LM正規化',
        notation_import_preview_display: '表示',
        notation_import_preview_buttons: 'ボタン',
        notation_import_preview_replacements: '置換',
        notation_import_preview_unknown: '未認識',
        notation_unknown_manage_title: '未認識トークンの処理',
        notation_unknown_manage_desc: '未認識語ごとに、無視・削除・置換(LM)を設定できます。',
        notation_unknown_term: '未認識',
        notation_unknown_settings: '設定',
        notation_unknown_ignore: '無視',
        notation_unknown_delete: '削除',
        notation_unknown_replace: '置換',
        notation_unknown_input: '入力(LM)',
        notation_unknown_test: 'テスト',
        notation_unknown_replace_to: '置換先LM',
        notation_unknown_action_ignore: '無視',
        notation_unknown_action_delete: '削除',
        notation_unknown_action_replace: '置換',
        notation_unknown_apply: '適用',
        notation_unknown_apply_existing: '適用',
        notation_preview_existing: '再読み込み',
        notation_test_placeholder: 'ここに入力して変換結果を確認 (例: 弱昇竜 > 236LP)',
        import_target_title: 'インポート対象の選択',
        import_target_desc: '複数キャラのデータが検出されました。取り込み対象を選択してください。',
        import_target_label: '対象キャラ',
        import_target_all: '検出した全キャラ',
        import_target_apply: '取り込み',
        import_target_cancel: '閉じる',
        xlsx_map_title: 'XLSX列マッピング',
        xlsx_map_desc: 'このシートの列を、読み込み先フィールドに割り当ててください。',
        xlsx_map_character: '割り当て中:',
        xlsx_map_header_row: 'ヘッダー行',
        xlsx_map_select_all: '全選択',
        xlsx_map_unselect_all: '全解除',
        xlsx_map_basic: '基本フィールド',
        xlsx_map_advanced: '詳細フィールド',
        xlsx_map_field: 'フィールド',
        xlsx_map_column: '列',
        xlsx_map_preview: 'プレビュー (先頭5行)',
        xlsx_map_raw_command: 'コマンド(元)',
        xlsx_map_norm_command: 'コマンド(正規化)',
        xlsx_map_buttons: 'ボタン',
        xlsx_map_summary: '取り込み内容',
        xlsx_map_notation: '表記変換',
        xlsx_map_apply: '取り込み',
        xlsx_map_cancel: '閉じる',
        xlsx_map_save_preset: 'このマッピングを保存',
        xlsx_map_none: '-',
        restore_title: '復元元を選択',
        restore_apply: '復元',
        restore_cancel: 'キャンセル',
        restore_notice: '自動バックアップはローカル保存のみです。重要なデータはEXPORTで保存してください。',
        bottom_open: '開く▲',
        bottom_close: '閉じる▼',
        bottom_open_title: '下部セクションを表示',
        bottom_close_title: '下部セクションを隠す',
        keyboard: 'キーボード',
        ps5: 'PS5',
        xbox: 'Xbox/XInput',
        dinput: 'D-Input',
        keymap_title: '入力設定',
        keymap_save: '保存',
        keymap_cancel: '閉じる',
        keymap_reassigned: 'キー {key} を {from} から {to} に移動しました。',
        multi_apply: '適用',
        multi_clear: 'クリア',
        tree_rail_aria: 'ツリーのレール表示（Dゲージ / ダメージ）',
        tree_rail_drive: 'Dゲージ',
        tree_rail_damage: 'ダメージ',
        tree_refresh: '再読み込み',
        tree_expand_all: 'すべて展開',
        tree_collapse_all: 'すべて折りたたみ',
        tree_detail_head: '選択中コンボ',
        tree_detail_empty: '枝を選択すると詳細を表示します。',
        tree_detail_not_in_tree: 'このコンボは現在のツリーに表示されていません（フィルター、空のコマンド、ツリーが解釈できない表記など）。',
        tree_open_url: 'URLを開く',
        tree_video_thumb_alt: '動画サムネイル',
        tree_ctx_expand: 'このノード配下を展開',
        tree_ctx_collapse: 'このノード配下を折りたたみ',
        tree_ctx_add_path: 'この経路でコンボを追加',
        tree_ctx_delete_children: '子コンボを削除',
        tree_char_alt: 'キャラクター',
        frame_version_prefix: 'データVer',
        game_version_prefix: 'ゲームVer',
      },
      ui_labels: {
        throw: '投げ',
        target_combo: 'タゲコン等',
        delay: 'ディレイ',
        hold: 'ホールド',
        cancel: 'キャンセル',
        jump: 'ジャンプ',
        impact: 'インパクト',
        F: 'フレーム',
        hit: 'ヒット',
        drive_parry: 'ドライブ\nパリィ',
        drive_rush: 'ドライブ\nラッシュ',
        cancel_rush: 'キャンセル\nラッシュ',
        bomb: '爆発',
        no_cancel: '未キャンセル',
      },
      values: {
        classic: 'クラシック',
        modern: 'モダン',
        both: '両方',
        semi: '準',
        safe_jump_backrise: '後転可',
        safe_jump_neutral_only: 'その場のみ',
        safe_jump_backrise_crossup: '後転可+その場めくり',
        close: '密着',
        tip: '先端',
        ground: '地上',
        air: '空中',
        wall: '壁',
        reverse_wall: '逆壁',
        near_wall: '壁付近',
        far_wall: '端端',
        stun: 'スタン',
        all_chars: '全キャラ',
        big_only: 'デカキャラのみ',
        no_big: 'デカキャラ以外',
        zangief: 'ザンギエフ',
        yes: '可',
        no: '不可',
        kd: 'ダウン',
        hkd: 'ハードダウン',
        crumple: 'よろけ',
        wall_bounce: '壁バウンド',
        wall_splat: '壁張り付き',
        launch: '打ち上げ',
        other: 'その他',
      },
      header_hints: {
        combo: 'コンボ入力列',
        conditions: 'コンボ開始時の条件',
        control_mode: 'コンボが可能な操作タイプ',
        distance: 'コンボ開始時の距離',
        position: 'コンボが可能な画面位置',
        counter: 'コンボが成立するカウンターヒット種別',
        bo_stun: 'バーンアウトやスタン状態が要求される場合',
        drive_req: 'コンボ開始時に必要な最小Dゲージ量',
        sa_req: 'コンボ開始時に必要なSAゲージ',
        vs_character: 'コンボが対応するキャラ',
        special: 'コンボに必要な特殊条件(例: 焔3、酔2、肩屋入りなど)',
        damage: 'ダメージ関連項目',
        damage_jp: 'コンボがジャストパリィ後の場合のダメージ',
        damage_bo_guard: 'コンボをBO中にガードさせた場合の削りダメージ',
        damage_normal: '開始が通常ヒットの場合のダメージ',
        damage_counter: '開始がカウンターの場合のダメージ',
        damage_punish: '開始がパニッシュカウンターの場合のダメージ',
        damage_poison_normal: '開始が通常ヒットの場合の毒DOT込みダメージ',
        damage_poison_counter: '開始がカウンターの場合の毒DOT込みダメージ',
        damage_poison_punish: '開始がパニッシュカウンターの場合の毒DOT込みダメージ',
        damage_normal_ca: '開始が通常ヒットの場合のダメージ(CA時)',
        damage_counter_ca: '開始がカウンターの場合のダメージ(CA時)',
        damage_punish_ca: '開始がパニッシュカウンターの場合のダメージ(CA時)',
        damage_poison_normal_ca: '開始が通常ヒットの場合の毒DOT込みダメージ(CA時)',
        damage_poison_counter_ca: '開始がカウンターの場合の毒DOT込みダメージ(CA時)',
        damage_poison_punish_ca: '開始がパニッシュカウンターの場合の毒DOT込みダメージ(CA時)',
        d_gauge_chip: '相手がバーンアウト時に与えるダメージ',
        d_guard: 'ガード時に相手のDゲージを削る量',
        d_normal: '通常ヒット時に相手のDゲージ削る量',
        d_pc: 'パニッシュカウンター時に相手のDゲージ削る量',
        d_delta: 'Dゲージの増減量',
        d_delta_self: '自分側のDゲージ増減量',
        d_delta_opp: '相手側のDゲージ増減量',
        d_eff: 'Dゲージ効率(通常ヒットダメージ/自分のDゲージ増減量)',
        sa_delta: 'SAゲージの増減量',
        sa_delta_self: '自分側のSAゲージ増減量',
        sa_delta_opp: '相手側のSAゲージ増量',
        carry: '運び距離(ヒット時)',
        end_distance: 'コンボ後の相対距離(ヒット時)',
        frame_adv: 'コンボ後のフレーム差(ヒット時)',
        opponent_state: 'コンボ後の相手の状態(KD/HKD/壁バウンド等)',
        side_switch: 'コンボ中に入替が発生したか(Yes/No)',
        safe_jump: 'コンボ後の詐欺飛びの可否',
        interrupt: '割込の可否。',
        oki: 'コンボの重ね記入欄(例: 立ちLP重ね、屈中P重ねなど)',
      },
      special_conditions: {
        none: '-',
        poison: '毒',
        focus: '集中',
        spirit: '肩屋入り',
        drunk1: '酔1',
        drunk2: '酔2',
        drunk3: '酔3',
        drunk4: '酔4',
        flame1: '焔1',
        flame2: '焔2',
        flame3: '焔3',
        flame4: '焔4',
        flame5: '焔5',
        mine: 'マイン',
        sa1: 'SA1時',
        sa2: 'SA2時',
        sa3: 'SA3時',
        doll1: '人形1',
        doll2: '人形2',
        doll3: '人形3',
        doll4: '人形4',
        doll5: '人形5',
        wind1: '風1',
        wind2: '風2',
        wind3: '風3',
        spray1: 'スプレー1',
        spray2: 'スプレー2',
        spray3: 'スプレー3',
        medal2: 'メダル2',
        medal3: 'メダル3',
        medal4: 'メダル4',
        medal5: 'メダル5',
        fuha1: '風破1',
        fuha2: '風破2',
        fuha3: '風破3',
        crest1: 'シンボル1',
        crest2: 'シンボル2',
        crest3: 'シンボル3',
        crest4: 'シンボル4',
        bayani: 'バヤニ',
      },
      sa_filters: {
        sa1: 'SA1',
        sa2: 'SA2',
        sa3: 'SA3',
        shungoku: '瞬獄殺',
        sin_sa2_1: 'Sin SA2-1',
        sin_sa2_2: 'Sin SA2-2',
      },
      versionLabel: 'Ver.',
      sample_notes: '基本コンボ',
      restore_sources: {
        import: 'インポート前',
        short: '直近',
        long: '長期',
        draft: '下書き',
      },
      messages: {
        exporting: '書き出し中...',
        export_html_complete: 'HTML書き出し完了。',
        export_html_failed: 'HTML書き出しに失敗しました。',
        export_xlsx_complete: 'XLSX書き出し完了。',
        export_xlsx_failed: 'XLSX書き出しに失敗しました。',
        export_json_complete: 'JSON書き出し完了。',
        export_json_failed: 'JSON書き出しに失敗しました。',
        export_failed: '書き出しに失敗しました。',
        export_jszip_missing: 'JSZipが読み込まれていません。',
        export_character_missing: 'キャラ情報が見つかりません。',
        export_no_combos: '書き出し対象のコンボがありません。',
        export_exceljs_missing: 'ExcelJSが読み込まれていません。',
        no_empty_rows: '空き行がありません。',
        dedupe_none: '重複は見つかりませんでした。',
        dedupe_confirm: '重複が{count}件見つかりました。削除しますか?',
        context_delete_confirm: 'このコンボを削除しますか?',
        context_delete_rows_confirm: '選択した{count}行を削除しますか?',
        context_clear_rows_confirm: '選択した{count}行の値をクリアしますか?',
        context_clear_values_confirm: '「{field}」列の値を全てクリアしますか?',
        context_text_filter_prompt: '「{field}」列の部分一致フィルターを入力してください(空欄で解除)。',
        context_copy_done: 'コマンドをコピーしました。',
        context_copy_failed: 'コピーに失敗しました。',
        restore_no_backup: '復元できるバックアップがありません。',
        restore_confirm: '{source}バックアップから復元しますか?',
        restore_choose_prompt: '復元元を番号で選択してください:\\n{options}\\n番号を入力:',
        restore_invalid_choice: '無効な番号です。',
        restore_done: 'バックアップから復元しました。',
        restore_failed: '復元に失敗しました。',
        restore_time_unknown: '時刻不明',
        import_select_character: 'インポートする前にキャラクターを選択してください。',
        import_filetype_only: 'JSONまたはXLSXファイルのみ読み込めます。',
        import_exceljs_missing: 'ExcelJSが読み込めていません。',
        import_sheet_not_found: 'シートが見つかりません。',
        import_unknown_sheets: '未知のシート名があるため中止しました: {sheets}\\nキャラ名と一致するシート名にしてください。',
        import_no_importable: '読み込めるデータがありません。',
        import_xlsx_failed: 'XLSXの読み込みに失敗しました。',
        import_notation_partial: '表記辞書で未認識の語がありました: {items}',
        notation_load_failed: '表記辞書の読み込みに失敗しました。',
        notation_add_failed: 'AliasとLMトークンを入力してください。',
        notation_add_warning: '追加しました(注意: {warnings})',
        notation_add_done: '追加/更新しました。',
        notation_reset_confirm: 'ユーザー辞書を初期化しますか?',
        notation_import_failed: '辞書JSONの読み込みに失敗しました。',
        notation_import_done: '辞書JSONを読み込みました。',
        notation_delete_confirm: 'このユーザーAliasを削除しますか?',
        notation_display_failed: '表示設定にはLMトークンが必要です。',
        notation_display_saved: '表示設定を保存しました。',
        notation_display_cleared: '表示設定を削除しました。',
        notation_apply_existing_none: '再正規化できる既存コンボがありません。',
        notation_apply_existing_done: '既存コンボを再正規化しました({updated}/{total}件更新)。',
        xlsx_map_required_command: 'コマンド列の割り当てが必要です。',
        xlsx_map_required_target: '取り込み対象のキャラクターを1つ以上選択してください。',
        xlsx_map_failed: 'XLSX列マッピングの処理に失敗しました。',
        warn_unknown_notation: '未認識の表記: {value}',
        warn_modern_mismatch: 'モダンでクラシック専用入力が含まれています',
        warn_classic_mismatch: 'クラシックでモダン専用入力が含まれています',
        compare_added: '{count}件を比較リストに追加しました。',
        compare_full: '比較リストは最大4件までです。',
        compare_need_two: '比較表示には2件以上のコンボが必要です。',
        compare_none_valid: '有効なコンボがないため比較を表示できません。',
        tree_combo_count: '{n} コンボ',
        tree_delete_children_confirm: 'このノード配下の子コンボ {n} 件を削除しますか？',
        save_status_saved: '保存済み',
        save_status_unsaved: '● 未保存',
        save_status_recovered: '● 復旧データ',
      },
    },
    en: {
      rows: {
        frame_meter: 'Frame Meter',
        command: 'Command',
        buttons: 'Buttons',
        notes: 'Notes',
      },
      presets: {
        full: 'Full',
        basic: 'Basic',
        simple: 'Simple',
        custom: 'Custom',
      },
      columns: {
        label: 'Cols:',
      },
      filter: {
        field_search: 'Field Search',
        keyword: 'Keyword',
        field_spec: 'Field:',
        command_first_hit: 'First Hit',
        command_any: 'Any',
        range_title: 'Range Search',
        range_group_conditions: 'Conditions',
        range_group_damage: 'Damage',
        range_group_damage_poison: 'Damage (Poison)',
        range_group_damage_ca: 'CA Damage',
        range_group_damage_poison_ca: 'Damage (Poison/CA)',
        range_group_d_gauge: 'D Gauge',
        range_group_sa_gauge: 'SA Gauge',
        range_group_other: 'Other',
        control: 'Control',
        distance: 'Distance',
        position: 'Position',
        counter: 'Counter',
        bo: 'BO/Stun',
        vs: 'Opp Character',
        interrupt: 'Interrupt',
        safe_jump: 'Safe Jump',
        special: 'Special Conditions',
        sa: 'SA',
        version: 'Ver.',
        oki: 'Meaty',
        clear: 'Clear',
        apply: 'Apply',
        no_options: 'No options',
      },
      ui: {
        quick_input: 'Quick Input',
        input: 'INPUT',
        customize: 'Customize',
        create: 'Create',
        duplicate: 'Duplicate',
        delete: 'Delete',
        context_duplicate: 'Duplicate Combo',
        context_delete: 'Delete Combo',
        context_copy_command: 'Copy Combo Command Text',
        context_frame_meter_details: 'Combo Details',
        context_lock_auto: 'Lock All Auto Fields',
        context_unlock_auto: 'Unlock All Auto Fields',
        context_copy_rows: 'Copy Rows',
        context_paste_rows: 'Paste',
        context_insert_copied_below: 'Insert Copied Below',
        context_delete_rows: 'Delete Rows',
        context_insert_rows: 'Insert Rows',
        context_clear_rows: 'Clear Values',
        context_open_in_tree: 'Open in Tree',
        context_add_to_compare: 'Add to compare',
        context_add_to_trial: 'Add to Combo Trial',
        context_remove_from_trial: 'Remove from Combo Trial',
        compare_tray_label: 'Compare ({n}/{max})',
        compare_open: 'Compare',
        compare_clear: 'Clear list',
        compare_title: 'Compare combos',
        compare_close: 'Close',
        compare_col_remove: 'Remove from compare',
        context_header_hide: 'Hide Column',
        context_header_show: 'Show Columns',
        context_sort_asc: 'Sort Ascending',
        context_sort_desc: 'Sort Descending',
        context_clear_values: 'Clear Values',
        context_convert_negative: 'Convert to Negative',
        layout_label: 'Layout:',
        layout_legacy: 'Legacy',
        layout_desktop: 'Desktop',
        context_clear_filter: 'Clear Filter',
        context_filter_search: 'Search',
        context_filter_select_all: '(Select All)',
        context_filter_blank: '(Blanks)',
        context_filter_numeric: 'Number Filter',
        context_filter_num_eq: 'Equals',
        context_filter_num_ne: 'Does Not Equal',
        context_filter_num_gt: 'Greater Than',
        context_filter_num_gte: 'Greater Than or Equal',
        context_filter_num_lt: 'Less Than',
        context_filter_num_lte: 'Less Than or Equal',
        context_filter_num_between: 'Between',
        context_filter_num_v1: 'Value 1',
        context_filter_num_v2: 'Value 2',
        context_filter_ok: 'OK',
        context_filter_cancel: 'Cancel',
        replace_title: 'Replace',
        replace_find: 'Find',
        replace_with: 'Replace with',
        replace_scope: 'Scope',
        replace_scope_selected: 'Selected rows',
        replace_scope_all: 'All combos',
        replace_apply: 'Replace',
        replace_close: 'Close',
        replace_to_advanced: 'Advanced Search',
        dedupe: 'Dedupe',
        restore: 'Restore',
        rows_show_all: 'Show All',
        rows_hide_all: 'Hide All',
        auto_input_toggle: 'Auto Input',
        auto_input_overwrite_toggle: 'Overwrite',
        notation_dict: 'Notation Dict',
        combo_details_title: 'Combo Details',
        combo_details_tags: 'Tags (Coming soon)',
        combo_details_notes: 'Notes',
        combo_details_oki: 'Oki',
        combo_details_extra_notes: 'Extra Notes',
        combo_details_url: 'URL',
        combo_details_head_this: 'This Combo',
        combo_details_head_starter_avg: 'Starter Average',
        combo_details_head_rank: 'RANK',
        combo_details_head_top: 'Top',
        combo_details_head_top_combo: 'Top Combo',
        combo_details_head_spent_avg: 'Average Per D Gauge Spent',
        combo_details_head_rank_spent: 'RANK',
        combo_details_head_top_spent: 'Top',
        combo_details_head_top_combo_spent: 'Top Combo',
        combo_details_row_damage: 'Damage',
        combo_details_row_dgauge_damage: 'D Gauge Damage',
        combo_details_row_dgauge_delta: 'D Gauge Delta',
        combo_details_row_dgauge_eff: 'D Gauge Efficiency',
        combo_details_row_sa_gain: 'SA Gauge Gain',
        combo_details_row_carry: 'Carry',
        combo_details_row_frame_adv: 'Frame Advantage',
        combo_details_tip_this: 'This combo values',
        combo_details_tip_starter_avg: 'Average of combos with the same starter',
        combo_details_tip_rank: 'Rank among combos with the same starter',
        combo_details_tip_top: 'Top value among combos with the same starter',
        combo_details_tip_top_combo: 'Top combo among combos with the same starter',
        combo_details_tip_spent_avg: 'Average of combos with the same starter and D gauge spent',
        combo_details_tip_rank_spent: 'Rank among combos with the same starter and D gauge spent',
        combo_details_tip_top_spent: 'Top value among combos with the same starter and D gauge spent',
        combo_details_tip_top_combo_spent: 'Top combo among combos with the same starter and D gauge spent',
        notation_display_title: 'Display Notation',
        notation_display_default: 'LM',
        notation_display_stcr: 'st./cr.',
        notation_display_jp_words: 'JP Stand/Crouch',
        notation_title: 'Notation Dictionary',
        notation_close: 'Close',
        notation_desc: 'Automatically converts import/paste notation aliases into LM tokens.',
        notation_hint_1: 'Example: "Light DP" -> "623LP"',
        notation_hint_2: 'Default entries are read-only. Add only the aliases you need.',
        notation_hint_3: 'Normalization runs automatically on JSON/XLSX import and command-field paste.',
        notation_existing_dict: 'Existing Dictionary',
        notation_normalize_title: 'Normalization Test',
        notation_normalize_desc: 'Preview updates automatically as you type.',
        notation_add: 'Add/Update',
        notation_reset: 'Reset',
        notation_export: 'Export',
        notation_import: 'Import',
        notation_test_preview: 'Preview',
        notation_test_original: 'Input',
        notation_test_normalized: 'Normalized',
        notation_test_replacements: 'Replacements',
        notation_test_unknown: 'Unknown',
        notation_table_alias: 'Alias',
        notation_table_lm: 'Command',
        notation_table_display: 'Buttons',
        notation_table_source: 'Source',
        notation_table_enabled: 'Enabled',
        notation_table_actions: 'Actions',
        notation_category_directional: 'Directional',
        notation_category_attack: 'Attack',
        notation_category_utility: 'Utility',
        notation_category_frequent: 'Frequent Commands',
        notation_category_user: 'User Custom',
        notation_source_default: 'Default',
        notation_source_user: 'User',
        notation_action_edit: 'Edit',
        notation_action_delete: 'Delete',
        notation_input_alias: 'Alias (e.g. Light DP)',
        notation_input_lm: 'LM Notation (e.g. 623LP)',
        notation_display_lm: 'Display LM (e.g. Jump)',
        notation_display_jp: 'Display JP (e.g. J)',
        notation_display_en: 'Display EN (e.g. j.)',
        notation_display_table_lm: 'LM',
        notation_display_table_jp: 'JP',
        notation_display_table_en: 'EN',
        notation_display_set: 'Set Display',
        notation_display_clear: 'Clear Display',
        notation_display_edit: 'Edit Display',
        notation_map_title: 'Notation Mapping',
        notation_map_desc: 'Use User Notation as the source and resolve LM/buttons from it (e.g. 屈強P -> 2HP).',
        notation_map_buttons: 'Buttons',
        notation_map_lm: 'LM Notation',
        notation_map_user: 'User Notation',
        notation_map_apply: 'Save Mapping',
        notation_import_preview_title: 'Existing Combo Notation Preview',
        notation_import_preview_desc: 'Review how current combo commands normalize into LM canonical notation and buttons.',
        notation_import_preview_idx: '#',
        notation_import_preview_input: 'Input',
        notation_import_preview_canonical: 'LM Canonical',
        notation_import_preview_display: 'Display',
        notation_import_preview_buttons: 'Buttons',
        notation_import_preview_replacements: 'Replacements',
        notation_import_preview_unknown: 'Unknown',
        notation_unknown_manage_title: 'Unknown Token Handling',
        notation_unknown_manage_desc: 'Choose how each unknown term should be handled: ignore, delete, or replace with LM notation.',
        notation_unknown_term: 'Unknown',
        notation_unknown_settings: 'Settings',
        notation_unknown_ignore: 'Ignore',
        notation_unknown_delete: 'Delete',
        notation_unknown_replace: 'Replace',
        notation_unknown_input: 'Input (LM)',
        notation_unknown_test: 'Test',
        notation_unknown_replace_to: 'Replace To (LM)',
        notation_unknown_action_ignore: 'Ignore',
        notation_unknown_action_delete: 'Delete',
        notation_unknown_action_replace: 'Replace',
        notation_unknown_apply: 'Apply',
        notation_unknown_apply_existing: 'Apply',
        notation_preview_existing: 'Reload',
        notation_test_placeholder: 'Type here to preview normalization (e.g. Light DP > 236LP)',
        import_target_title: 'Select Import Target',
        import_target_desc: 'Multiple character datasets were detected. Choose what to import.',
        import_target_label: 'Target Character',
        import_target_all: 'All detected characters',
        import_target_apply: 'Import',
        import_target_cancel: 'Close',
        xlsx_map_title: 'XLSX Column Mapping',
        xlsx_map_desc: 'Map this sheet columns to import fields.',
        xlsx_map_character: 'Mapping Target',
        xlsx_map_header_row: 'Header row',
        xlsx_map_select_all: 'Select all',
        xlsx_map_unselect_all: 'Unselect all',
        xlsx_map_basic: 'Basic fields',
        xlsx_map_advanced: 'Advanced fields',
        xlsx_map_field: 'Field',
        xlsx_map_column: 'Column',
        xlsx_map_preview: 'Preview (first 5 rows)',
        xlsx_map_raw_command: 'Raw command',
        xlsx_map_norm_command: 'Normalized command',
        xlsx_map_buttons: 'Buttons',
        xlsx_map_summary: 'Imported fields',
        xlsx_map_notation: 'Notation',
        xlsx_map_apply: 'Import',
        xlsx_map_cancel: 'Close',
        xlsx_map_save_preset: 'Save this mapping',
        xlsx_map_none: '-',
        restore_title: 'Choose Restore Source',
        restore_apply: 'Restore',
        restore_cancel: 'Cancel',
        restore_notice: 'Auto backups are local-only. Use EXPORT for reliable external backups.',
        bottom_open: 'Open ▲',
        bottom_close: 'Close ▼',
        bottom_open_title: 'Show bottom section',
        bottom_close_title: 'Hide bottom section',
        keyboard: 'Keyboard',
        ps5: 'PS5',
        xbox: 'Xbox/XInput',
        dinput: 'D-Input',
        keymap_title: 'Customize Input',
        keymap_save: 'Save',
        keymap_cancel: 'Cancel',
        keymap_reassigned: 'Moved {key} from {from} to {to}.',
        multi_apply: 'Apply',
        multi_clear: 'Clear',
        tree_rail_aria: 'Tree rail scale (D Gauge / Damage)',
        tree_rail_drive: 'D Gauge',
        tree_rail_damage: 'Damage',
        tree_refresh: 'Refresh',
        tree_expand_all: 'Expand All',
        tree_collapse_all: 'Collapse All',
        tree_detail_head: 'Selected Combo',
        tree_detail_empty: 'Select a branch to show details.',
        tree_detail_not_in_tree: 'This combo is not on the current tree (filters, empty command, or notation the tree cannot parse).',
        tree_open_url: 'Open URL',
        tree_video_thumb_alt: 'Video thumbnail',
        tree_ctx_expand: 'Expand subtree',
        tree_ctx_collapse: 'Collapse subtree',
        tree_ctx_add_path: 'Add combo from this path',
        tree_ctx_delete_children: 'Delete child combos',
        tree_char_alt: 'Character',
        frame_version_prefix: 'Data Ver',
        game_version_prefix: 'Game Ver',
      },
      ui_labels: {
        throw: 'Throw',
        target_combo: 'Link',
        delay: 'Delay',
        hold: 'Hold',
        cancel: 'Cancel',
        jump: 'Jump',
        impact: 'Impact',
        drive_parry: 'Drive\nParry',
        drive_rush: 'Drive\nRush',
        cancel_rush: 'Cancel\nRush',
        bomb: 'Bomb',
        F: 'Frames',
        hit: 'Hit',
        no_cancel: 'No\nCancel',
      },
      values: {
        classic: 'Classic',
        modern: 'Modern',
        both: 'Both',
        semi: 'Semi',
        safe_jump_backrise: 'Back Rise',
        safe_jump_neutral_only: 'Neutral Only',
        safe_jump_backrise_crossup: 'Back Rise + Neutral CU',
        close: 'Close',
        tip: 'Tip',
        ground: 'Ground',
        air: 'Air',
        wall: 'Corner',
        reverse_wall: 'Cornered',
        near_wall: 'Near C',
        far_wall: 'CtoC',
        stun: 'Stun',
        all_chars: 'All',
        big_only: 'Big Only',
        no_big: 'No Big',
        zangief: 'Zangief',
        yes: 'Yes',
        no: 'No',
        kd: 'KD',
        hkd: 'HKD',
        crumple: 'Crumple',
        wall_bounce: 'Wall Bounce',
        wall_splat: 'Wall Splat',
        launch: 'Launch',
        other: 'Other',
      },
      header_hints: {
        combo: 'Main combo input columns.',
        conditions: 'Conditions required before starting the combo.',
        control_mode: 'Control type: Classic or Modern.',
        distance: 'Starting distance.',
        position: 'Screen position.',
        counter: 'Counter hit type.',
        bo_stun: 'Burnout / Stun state.',
        drive_req: 'Required starting Drive Gauge.',
        sa_req: 'Required starting SA Gauge.',
        vs_character: 'Character-specific condition.',
        special: 'Special state requirement.',
        damage: 'Damage-related values.',
        damage_jp: 'Damage after Just Parry.',
        damage_bo_guard: 'Chip damage while opponent is in Burnout.',
        damage_normal: 'Normal hit damage.',
        damage_counter: 'Counter-hit damage.',
        damage_punish: 'Punish-counter hit damage.',
        damage_poison_normal: 'Normal hit poison-variant damage.',
        damage_poison_counter: 'Counter-hit poison-variant damage.',
        damage_poison_punish: 'Punish-counter hit poison-variant damage.',
        damage_normal_ca: 'Normal hit damage with CA.',
        damage_counter_ca: 'Counter-hit damage with CA.',
        damage_punish_ca: 'Punish-counter hit damage with CA.',
        damage_poison_normal_ca: 'Normal hit poison-variant damage with CA.',
        damage_poison_counter_ca: 'Counter-hit poison-variant damage with CA.',
        damage_poison_punish_ca: 'Punish-counter hit poison-variant damage with CA.',
        d_gauge_chip: 'Drive Gauge damage dealt to opponent.',
        d_guard: 'Drive damage on block.',
        d_normal: 'Drive damage on normal hit.',
        d_pc: 'Drive damage on punish counter.',
        d_delta: 'Drive Gauge gain/loss.',
        d_delta_self: 'Your Drive Gauge gain/loss.',
        d_delta_opp: 'Opponent Drive Gauge gain/loss.',
        d_eff: 'Drive Gauge efficiency.',
        sa_delta: 'SA Gauge gain/loss.',
        sa_delta_self: 'Your SA Gauge gain/loss.',
        sa_delta_opp: 'Opponent SA Gauge gain/loss.',
        carry: 'Carry distance on hit.',
        end_distance: 'Post-combo distance on hit.',
        frame_adv: 'Post-combo frame advantage on hit.',
        opponent_state: 'Opponent state at combo end (KD/HKD/Wall Bounce etc).',
        side_switch: 'Whether side switch occurred during the combo (Yes/No).',
        safe_jump: 'Safe-jump availability.',
        interrupt: 'Interrupt availability.',
        oki: 'Meaty setup availability.',
      },
      special_conditions: {
        none: '-',
        poison: 'Poison',
        focus: 'Focus',
        spirit: 'Spirit',
        drunk1: 'Drink 1',
        drunk2: 'Drink 2',
        drunk3: 'Drink 3',
        drunk4: 'Drink 4',
        flame1: 'Flame 1',
        flame2: 'Flame 2',
        flame3: 'Flame 3',
        flame4: 'Flame 4',
        flame5: 'Flame 5',
        mine: 'Mine',
        sa1: 'SA1 Active',
        sa2: 'SA2 Active',
        sa3: 'SA3 Active',
        doll1: 'Doll 1',
        doll2: 'Doll 2',
        doll3: 'Doll 3',
        doll4: 'Doll 4',
        doll5: 'Doll 5',
        wind1: 'Wind 1',
        wind2: 'Wind 2',
        wind3: 'Wind 3',
        spray1: 'Spray 1',
        spray2: 'Spray 2',
        spray3: 'Spray 3',
        medal2: 'Medal 2',
        medal3: 'Medal 3',
        medal4: 'Medal 4',
        medal5: 'Medal 5',
        fuha1: 'Fuha 1',
        fuha2: 'Fuha 2',
        fuha3: 'Fuha 3',
        crest1: 'Crest 1',
        crest2: 'Crest 2',
        crest3: 'Crest 3',
        crest4: 'Crest 4',
        bayani: 'Bayani',
      },
      sa_filters: {
        sa1: 'SA1',
        sa2: 'SA2',
        sa3: 'SA3',
        shungoku: 'Shungoku',
        sin_sa2_1: 'Sin SA2-1',
        sin_sa2_2: 'Sin SA2-2',
      },
      versionLabel: 'Ver.',
      sample_notes: 'Basic Combo',
      restore_sources: {
        import: 'Pre-Import',
        short: 'Recent',
        long: 'Long',
        draft: 'Draft',
      },
      messages: {
        exporting: 'Exporting...',
        export_html_complete: 'HTML export complete.',
        export_html_failed: 'HTML export failed.',
        export_xlsx_complete: 'XLSX export complete.',
        export_xlsx_failed: 'XLSX export failed.',
        export_json_complete: 'JSON export complete.',
        export_json_failed: 'JSON export failed.',
        export_failed: 'Export failed.',
        export_jszip_missing: 'JSZip is not loaded.',
        export_character_missing: 'Character data was not found.',
        export_no_combos: 'No combos to export.',
        export_exceljs_missing: 'ExcelJS is not loaded.',
        no_empty_rows: 'No empty rows available.',
        dedupe_none: 'No duplicates were found.',
        dedupe_confirm: '{count} duplicates found. Delete them?',
        context_delete_confirm: 'Delete this combo?',
        context_delete_rows_confirm: 'Delete {count} selected rows?',
        context_clear_rows_confirm: 'Clear values in {count} selected rows?',
        context_clear_values_confirm: 'Clear all values in column "{field}"?',
        context_text_filter_prompt: 'Enter a contains filter for "{field}" (leave empty to clear).',
        context_copy_done: 'Command copied.',
        context_copy_failed: 'Failed to copy command.',
        restore_no_backup: 'No backup is available to restore.',
        restore_confirm: 'Restore from the {source} backup?',
        restore_choose_prompt: 'Select a restore source by number:\\n{options}\\nEnter number:',
        restore_invalid_choice: 'Invalid selection.',
        restore_done: 'Restored from backup.',
        restore_failed: 'Restore failed.',
        restore_time_unknown: 'Unknown time',
        import_select_character: 'Select a character before importing.',
        import_filetype_only: 'Only JSON or XLSX files are supported.',
        import_exceljs_missing: 'ExcelJS is not loaded.',
        import_sheet_not_found: 'No worksheet was found.',
        import_unknown_sheets: 'Import aborted due to unknown sheet names: {sheets}\\nUse sheet names that match character names.',
        import_no_importable: 'No importable data found.',
        import_xlsx_failed: 'Failed to import XLSX.',
        import_notation_partial: 'Some terms were not recognized by notation dictionary: {items}',
        notation_load_failed: 'Failed to load notation dictionary.',
        notation_add_failed: 'Enter both alias and LM token.',
        notation_add_warning: 'Mapping saved (warning: {warnings})',
        notation_add_done: 'Mapping saved.',
        notation_reset_confirm: 'Reset all user notation mappings?',
        notation_import_failed: 'Failed to import notation JSON.',
        notation_import_done: 'Notation JSON imported.',
        notation_delete_confirm: 'Delete this user alias?',
        notation_display_failed: 'LM token is required for display mapping.',
        notation_display_saved: 'Display mapping saved.',
        notation_display_cleared: 'Display mapping cleared.',
        notation_apply_existing_none: 'No existing combos were available to renormalize.',
        notation_apply_existing_done: 'Renormalized existing combos ({updated}/{total} updated).',
        xlsx_map_required_command: 'Command column mapping is required.',
        xlsx_map_required_target: 'Select at least one import target character.',
        xlsx_map_failed: 'Failed to process XLSX column mapping.',
        warn_unknown_notation: 'Unrecognized notation: {value}',
        warn_modern_mismatch: 'Contains Classic-only tokens while mode is Modern',
        warn_classic_mismatch: 'Contains Modern-only tokens while mode is Classic',
        compare_added: 'Added {count} combo(s) to the compare list.',
        compare_full: 'Compare list is full (max 4).',
        compare_need_two: 'Add at least two combos to compare.',
        compare_none_valid: 'No valid combos to compare.',
        tree_combo_count: '{n} combos',
        tree_delete_children_confirm: 'Delete {n} child combos under this node?',
        save_status_saved: 'Saved',
        save_status_unsaved: '● Unsaved',
        save_status_recovered: '● Recovered Draft',
      },
    },
  };

  const UI_LABEL_KEY_MAP = (() => {
    const map = new Map();
    const jpLabels = (COMBO_I18N.jp && COMBO_I18N.jp.ui_labels) || {};
    Object.entries(jpLabels).forEach(([key, jp]) => {
      const normalized = String(jp || '').replace(/\s+/g, '');
      if (normalized) map.set(normalized, key);
      const noBreak = normalized.replace(/\n/g, '');
      if (noBreak) map.set(noBreak, key);
    });
    return map;
  })();

  function translateUiLabel(value, lang) {
    const active = lang || getComboLang();
    const raw = String(value || '');
    if (!raw) return raw;
    const normalized = raw.replace(/\s+/g, '');
    const key = UI_LABEL_KEY_MAP.get(normalized);
    if (!key) return raw;
    return (COMBO_I18N[active] && COMBO_I18N[active].ui_labels && COMBO_I18N[active].ui_labels[key]) || raw;
  }

  const normalizeSpecialConditionLabel = (text) =>
    String(text || '')
      .replace(/\s+/g, '')
      .toLowerCase();

  const SPECIAL_CONDITION_KEY_MAP = (() => {
    const map = new Map();
    const jp = (COMBO_I18N.jp && COMBO_I18N.jp.special_conditions) || {};
    const en = (COMBO_I18N.en && COMBO_I18N.en.special_conditions) || {};
    Object.entries(jp).forEach(([key, label]) => {
      const normalized = normalizeSpecialConditionLabel(label);
      if (normalized) map.set(normalized, key);
    });
    Object.entries(en).forEach(([key, label]) => {
      const normalized = normalizeSpecialConditionLabel(label);
      if (normalized) map.set(normalized, key);
    });
    return map;
  })();

  const SA_FILTER_DEFINITIONS = [
    { value: 'sa1', key: 'sa1', fallback: 'SA1' },
    { value: 'sa2', key: 'sa2', fallback: 'SA2' },
    { value: 'sa3', key: 'sa3', fallback: 'SA3' },
    { value: 'shungoku', key: 'shungoku', fallback: '瞬獄殺' },
    { value: 'sin_sa2_1', key: 'sin_sa2_1', fallback: 'Sin SA2-1' },
    { value: 'sin_sa2_2', key: 'sin_sa2_2', fallback: 'Sin SA2-2' },
  ];
  const SA_FILTER_BY_CHARACTER = {
    default: ['sa1', 'sa2', 'sa3'],
    gouki_akuma: ['sa1', 'sa2', 'sa3', 'shungoku', 'sin_sa2_1', 'sin_sa2_2'],
    vega_mbison: ['sa1', 'sa2', 'sa3', 'sin_sa2_1', 'sin_sa2_2'],
  };
  const SA_COMMAND_PATTERNS = {
    sa1: [
      /(?:236236|214214)(?:\s*\+\s*|\s*)(?:LP|LK|L)\b/i,
      // Modern compact SA1: H SP / 6HSP.
      // H SP is only valid at command start or after a separator token.
      /\b6\s*(?:\+\s*)?H(?:\s*\+\s*|\s*)SP\b/i,
      /^\s*H(?:\s*\+\s*|\s*)SP\b/i,
      /(?:^|[>,/xX+\-]|\bxx\b)\s*H(?:\s*\+\s*|\s*)SP\b/i,
    ],
    sa2: [
      /(?:236236|214214)(?:\s*\+\s*|\s*)(?:MP|MK|M)\b/i,
      // Modern compact SA2: 4H SP
      /\b4\s*(?:\+\s*)?H(?:\s*\+\s*|\s*)SP\b/i,
    ],
    sa3: [
      /(?:236236|214214)(?:\s*\+\s*|\s*)(?:HP|HK|H)\b/i,
      // Terry SA3 accepted input: 21416MKHP (and separated variants).
      /\b21416(?:\s*\+\s*|\s*)MK(?:\s*\+\s*|\s*)HP\b/i,
      // Modern compact SA3: 2H SP
      /\b2\s*(?:\+\s*)?H(?:\s*\+\s*|\s*)SP\b/i,
    ],
    shungoku: [
      /瞬獄|しゅんごく|SHUNGOKU|RAGING\s*DEMON/i,
      // Classic: LP LP 6LK HP (single move command, no route separators).
      /\bLP\b[\s+xX,/\-]*\bLP\b[\s+xX,/\-]*\b6(?:\s*\+\s*)?(?:LK|K)\b[\s+xX,/\-]*\b(?:HP|P)\b/i,
      /\bLPLP6(?:LK|K)(?:HP|P)\b/i,
      // Modern: L L M H (single move command, no route separators).
      /\bL\b[\s+xX,/\-]*\bL\b[\s+xX,/\-]*\bM\b[\s+xX,/\-]*\bH\b/i,
      // Modern short compact entry.
      /\bLLMH\b/i,
    ],
    sin_sa2_1: [
      // SA2-1: 214214P / 214214K / 22MH / 22LMH
      /\b214214(?:\s*\+\s*|\s*)(?:P|K)\b/i,
      /\b22(?:\s*\+\s*|\s*)M(?:\s*\+\s*|\s*)H\b/i,
      /\b22(?:\s*\+\s*|\s*)L(?:\s*\+\s*|\s*)M(?:\s*\+\s*|\s*)H\b/i,
    ],
    sin_sa2_2: [
      // SA2-2: 22PPP / 22LM
      /\b22(?:\s*\+\s*|\s*)PPP\b/i,
      /\b22(?:\s*\+\s*|\s*)L(?:\s*\+\s*|\s*)M\b/i,
    ],
  };
  const saFilterTagCache = new Map();

  function translateSpecialConditionToken(token, lang) {
    const active = lang || getComboLang();
    const normalized = normalizeSpecialConditionLabel(token);
    const key = SPECIAL_CONDITION_KEY_MAP.get(normalized);
    if (!key) return token;
    return comboT(`special_conditions.${key}`, active) || token;
  }

  function formatSpecialConditionDisplay(raw, lang) {
    if (!raw) return '';
    const tokens = parseMultiValue(raw);
    if (!tokens.length) return raw;
    return tokens.map((token) => translateSpecialConditionToken(token, lang)).join(', ');
  }

  function getMultiInputRawValue(input) {
    if (!input) return '';
    return input.dataset && input.dataset.rawValue != null ? input.dataset.rawValue : input.value;
  }

  const COMBO_HEADER_ENTRIES = [
    { jp: 'コンボ', en: 'Combo' },
    { jp: '条件', en: 'Conditions' },
    { jp: '操作方法', en: 'Controls' },
    { jp: '距離', en: 'Distance' },
    { jp: '位置', en: 'Position' },
    { jp: 'カウンター', en: 'Counter' },
    { jp: 'BO/スタン', en: 'BO/Stun' },
    { jp: '最小Dゲージ', en: 'Min D Gauge' },
    { jp: '最小SAゲージ', en: 'Min SA Gauge' },
    { jp: '対応キャラ', en: 'Opp Character' },
    { jp: '特殊条件', en: 'Special Conditions' },
    { jp: 'ダメージ', en: 'Damage' },
    { jp: 'ダメージ(CA)', en: 'Damage (CA)' },
    { jp: 'ダメージ(毒)', en: 'Damage (Poison)' },
    { jp: 'ダメージ(毒/CA)', en: 'Damage (Poison/CA)' },
    { jp: 'ジャスパ後', en: 'After Just Parry' },
    { jp: 'BOガード時', en: 'BO Block' },
    { jp: '通常', en: 'Normal' },
    { jp: 'C', en: 'C' },
    { jp: 'PC', en: 'PC' },
    { jp: '通常(CA)', en: 'Normal (CA)' },
    { jp: 'C(CA)', en: 'C (CA)' },
    { jp: 'PC(CA)', en: 'PC (CA)' },
    { jp: '通常(毒)', en: 'Normal (Poison)' },
    { jp: 'C(毒)', en: 'C (Poison)' },
    { jp: 'PC(毒)', en: 'PC (Poison)' },
    { jp: '通常(毒/CA)', en: 'Normal (Poison/CA)' },
    { jp: 'C(毒/CA)', en: 'C (Poison/CA)' },
    { jp: 'PC(毒/CA)', en: 'PC (Poison/CA)' },
    { jp: 'ガード時', en: 'Blocked' },
    { jp: 'Dゲージ削り', en: 'D Gauge Damage' },
    { jp: 'Dゲージ増減', en: 'D Gauge Δ' },
    { jp: 'Dゲージ効率', en: 'D Gauge Eff.' },
    { jp: 'SAゲージ増減', en: 'SA Gauge Δ' },
    { jp: '運びヒット時', en: 'Carry<br>on Hit' },
    { jp: 'コンボ後距離ヒット時', en: 'End Dist<br>on Hit' },
    { jp: 'フレーム差ヒット時', en: 'Frame Adv<br>on Hit' },
    { jp: '相手状態', en: 'Opp State' },
    { jp: '詐欺飛び', en: 'Safe Jump' },
    { jp: '入替', en: 'Side Switch' },
    { jp: '割込', en: 'Interrupt' },
    { jp: '重ね', en: 'Meaty' },
    { jp: '自分', en: 'Self' },
    { jp: '相手', en: 'Opp' },
    { jp: 'Ver.', en: 'Ver.' },
  ];

  const COMBO_RANGE_LABELS = {
    drive_req: { jp: '開始<br>Dゲージ', en: 'Min D<br>Gauge' },
    sa_req: { jp: '開始<br>SAゲージ', en: 'Min SA<br>Gauge' },
    damage_jp: { jp: 'ジャスパ後<br>ダメージ', en: 'Damage After<br>Just Parry' },
    damage_bo_guard: { jp: 'BO時<br>削りダメージ', en: 'Chip Damage<br>During BO' },
    damage_normal: { jp: '通常ダメージ', en: 'Normal<br>Damage' },
    damage_counter: { jp: 'C時<br>ダメージ', en: 'C<br>Damage' },
    damage_punish: { jp: 'PC時<br>ダメージ', en: 'PC<br>Damage' },
    damage_poison_normal: { jp: '通常(毒)<br>ダメージ', en: 'Normal (Poison)<br>Damage' },
    damage_poison_counter: { jp: 'C(毒)<br>ダメージ', en: 'C (Poison)<br>Damage' },
    damage_poison_punish: { jp: 'PC(毒)<br>ダメージ', en: 'PC (Poison)<br>Damage' },
    damage_normal_ca: { jp: '通常(CA)<br>ダメージ', en: 'Normal (CA)<br>Damage' },
    damage_counter_ca: { jp: 'C(CA)<br>ダメージ', en: 'C (CA)<br>Damage' },
    damage_punish_ca: { jp: 'PC(CA)<br>ダメージ', en: 'PC (CA)<br>Damage' },
    damage_poison_normal_ca: { jp: '通常(毒/CA)<br>ダメージ', en: 'Normal (Poison/CA)<br>Damage' },
    damage_poison_counter_ca: { jp: 'C(毒/CA)<br>ダメージ', en: 'C (Poison/CA)<br>Damage' },
    damage_poison_punish_ca: { jp: 'PC(毒/CA)<br>ダメージ', en: 'PC (Poison/CA)<br>Damage' },
    d_guard: { jp: 'Dゲージ削り<br>ガード時', en: 'Drive Damage<br> on Block' },
    d_normal: { jp: 'Dゲージ削り<br>通常', en: 'Drive Damage<br>Normal' },
    d_pc: { jp: 'Dゲージ削り<br>パニカン時', en: 'Drive Damage<br> on PC' },
    drive_delta: { jp: 'Dゲージ増減<br>自分', en: 'D Gauge Δ<br>Self' },
    drive_delta_opponent: { jp: 'Dゲージ増減<br>相手', en: 'D Gauge Δ<br>Opp' },
    drive_efficiency: { jp: 'Dゲージ効率', en: 'Drive Eff.' },
    sa_delta: { jp: 'SAゲージ増減<br>自分', en: 'SA Δ<br>Self' },
    sa_delta_opponent: { jp: 'SAゲージ増減<br>相手', en: 'SA Δ<br>Opp' },
    carry_distance: { jp: '運び<br>ヒット時', en: 'Carry<br>on Hit' },
    end_distance: { jp: 'コンボ後距離<br>ヒット時', en: 'End Dist<br>on Hit' },
    frame_adv: { jp: 'フレーム差<br>ヒット時', en: 'Frame Adv<br> on Hit' },
  };

  function getRangeLabel(field, lang) {
    const entry = COMBO_RANGE_LABELS[field];
    if (!entry) return null;
    const active = lang || getComboLang();
    return active === 'en' ? entry.en : entry.jp;
  }

  const COMBO_RANGE_CATEGORIES = [
    { key: 'conditions', fields: ['drive_req', 'sa_req'] },
    {
      key: 'damage',
      fields: [
        'damage_jp',
        'damage_bo_guard',
        'damage_normal',
        'damage_counter',
        'damage_punish',
      ],
    },
    {
      key: 'damage_poison',
      fields: [
        'damage_normal_ca',
        'damage_counter_ca',
        'damage_punish_ca',
      ],
    },
    {
      key: 'damage_ca',
      fields: [
        'damage_poison_normal',
        'damage_poison_counter',
        'damage_poison_punish',
      ],
    },
    {
      key: 'damage_poison_ca',
      fields: [
        'damage_poison_normal_ca',
        'damage_poison_counter_ca',
        'damage_poison_punish_ca',
      ],
    },
    { key: 'd_gauge', fields: ['d_guard', 'd_normal', 'd_pc', 'drive_delta', 'drive_delta_opponent', 'drive_efficiency'] },
    { key: 'sa_gauge', fields: ['sa_delta', 'sa_delta_opponent'] },
    { key: 'other', fields: ['carry_distance', 'end_distance', 'frame_adv'] },
  ];

  function ensureRangeCategoryLayout(panel) {
    const root = panel || qs('comboFilterPanel');
    if (!root) return;
    const grid = root.querySelector('.range-grid');
    if (!grid) return;
    if (grid.dataset.categorized === 'true') {
      const hasLatestLayout = !!grid.querySelector('.combo-range-layout-table');
      const hasDamageCaSection = !!grid.querySelector('[data-range-section="damage_ca"]');
      const hasDamagePoisonSection = !!grid.querySelector('[data-range-section="damage_poison"]');
      const hasDamagePoisonCaSection = !!grid.querySelector('[data-range-section="damage_poison_ca"]');
      const otherSectionCount = grid.querySelectorAll('[data-range-section="other"]').length;
      const hasDuplicateOtherSection = otherSectionCount > 1;
      if (
        hasLatestLayout
        && hasDamageCaSection
        && hasDamagePoisonSection
        && hasDamagePoisonCaSection
        && !hasDuplicateOtherSection
      ) return;
      // Rebuild if an older categorized layout was already applied.
      grid.dataset.categorized = 'false';
    }
    const buildRangeRowElement = (field) => {
      const row = document.createElement('div');
      row.className = 'range-row';
      row.dataset.field = field;
      row.innerHTML = `
        <span class="range-label"></span>
        <div class="range-inputs">
          <input type="text" inputmode="numeric" class="range-exact" placeholder="exact">
          <div class="range-minmax">
            <input type="text" inputmode="numeric" class="range-min" placeholder="min">
            <span class="range-sep">~</span>
            <input type="text" inputmode="numeric" class="range-max" placeholder="max">
          </div>
        </div>
      `;
      return row;
    };
    const rowMap = new Map();
    Array.from(grid.querySelectorAll('.range-row')).forEach((row) => {
      const field = String(row.dataset.field || '').trim();
      if (!field) return;
      rowMap.set(field, row);
    });
    const table = document.createElement('table');
    table.className = 'combo-xlsx-map-layout-table combo-range-layout-table';
    const tbody = document.createElement('tbody');
    const usedFields = new Set();
    const COLUMN_COUNT = 6;
    const createSectionRow = (categoryKey, split = null) => {
      const tr = document.createElement('tr');
      tr.className = `combo-xlsx-map-layout-section range-layout-section${split ? ' split' : ''}`;
      if (split && split.left && split.right) {
        const leftTh = document.createElement('th');
        leftTh.colSpan = Number(split.left.colspan) || 1;
        leftTh.dataset.rangeSection = split.left.key;
        tr.appendChild(leftTh);
        const rightTh = document.createElement('th');
        rightTh.colSpan = Number(split.right.colspan) || 1;
        if (split.right.key) {
          rightTh.dataset.rangeSection = split.right.key;
        } else {
          rightTh.className = 'empty';
        }
        tr.appendChild(rightTh);
        if (leftTh.colSpan + rightTh.colSpan < COLUMN_COUNT) {
          const emptyTh = document.createElement('th');
          emptyTh.className = 'empty';
          emptyTh.colSpan = COLUMN_COUNT - leftTh.colSpan - rightTh.colSpan;
          tr.appendChild(emptyTh);
        }
        return tr;
      }
      const th = document.createElement('th');
      th.colSpan = COLUMN_COUNT;
      th.dataset.rangeSection = categoryKey;
      tr.appendChild(th);
      return tr;
    };
    const appendFieldRows = (fields) => {
      const normalized = (fields || []).filter(Boolean);
      if (!normalized.length) return;
      for (let i = 0; i < normalized.length; i += COLUMN_COUNT) {
        const chunk = normalized.slice(i, i + COLUMN_COUNT);
        const tr = document.createElement('tr');
        tr.className = 'range-layout-data-row';
        chunk.forEach((field) => {
          const td = document.createElement('td');
          td.className = 'combo-xlsx-map-layout-cell range-layout-cell';
          td.dataset.field = field;
          const row = rowMap.get(field);
          if (row) {
            td.appendChild(row);
            usedFields.add(field);
          }
          tr.appendChild(td);
        });
        for (let pad = chunk.length; pad < COLUMN_COUNT; pad += 1) {
          const empty = document.createElement('td');
          empty.className = 'combo-xlsx-map-layout-empty range-layout-empty';
          tr.appendChild(empty);
        }
        tbody.appendChild(tr);
      }
    };
    const appendFixedFieldRow = (fields) => {
      const tr = document.createElement('tr');
      tr.className = 'range-layout-data-row';
      const normalized = (Array.isArray(fields) ? fields.slice(0, COLUMN_COUNT) : []);
      normalized.forEach((field) => {
        if (!field) {
          const empty = document.createElement('td');
          empty.className = 'combo-xlsx-map-layout-empty range-layout-empty';
          tr.appendChild(empty);
          return;
        }
        const td = document.createElement('td');
        td.className = 'combo-xlsx-map-layout-cell range-layout-cell';
        td.dataset.field = field;
        let row = rowMap.get(field);
        if (!row && COMBO_RANGE_LABELS[field]) {
          row = buildRangeRowElement(field);
          rowMap.set(field, row);
        }
        if (row) {
          td.appendChild(row);
          usedFields.add(field);
        }
        tr.appendChild(td);
      });
      for (let i = normalized.length; i < COLUMN_COUNT; i += 1) {
        const empty = document.createElement('td');
        empty.className = 'combo-xlsx-map-layout-empty range-layout-empty';
        tr.appendChild(empty);
      }
      tbody.appendChild(tr);
    };

    // Top: Conditions + Other (same row)
    tbody.appendChild(createSectionRow(null, {
      left: { key: 'conditions', colspan: 2 },
      right: { key: 'other', colspan: 4 },
    }));
    appendFixedFieldRow(['drive_req', 'sa_req', 'carry_distance', 'end_distance', 'frame_adv', null]);

    // Damage + Damage (CA)
    tbody.appendChild(createSectionRow(null, {
      left: { key: 'damage', colspan: 3 },
      right: { key: 'damage_ca', colspan: 3 },
    }));
    appendFixedFieldRow([
      'damage_jp',
      'damage_bo_guard',
      'damage_normal',
      'damage_normal_ca',
      'damage_counter_ca',
      'damage_punish_ca',
    ]);
    appendFixedFieldRow([
      'damage_counter',
      'damage_punish',
      null,
      null,
      null,
      null,
      null,
      null,
    ]);

    // Damage (Poison) + Damage (Poison/CA)
    tbody.appendChild(createSectionRow(null, {
      left: { key: 'damage_poison', colspan: 3 },
      right: { key: 'damage_poison_ca', colspan: 3 },
    }));
    appendFixedFieldRow([
      'damage_poison_normal',
      'damage_poison_counter',
      'damage_poison_punish',
      'damage_poison_normal_ca',
      'damage_poison_counter_ca',
      'damage_poison_punish_ca',
    ]);

    // Drive Gauge
    tbody.appendChild(createSectionRow('d_gauge'));
    appendFixedFieldRow(['d_guard', 'd_normal', 'd_pc', 'drive_delta', 'drive_delta_opponent', 'drive_efficiency']);

    // SA Gauge
    tbody.appendChild(createSectionRow(null, {
      left: { key: 'sa_gauge', colspan: 2 },
      right: { key: '', colspan: 4 },
    }));
    appendFixedFieldRow(['sa_delta', 'sa_delta_opponent', null, null, null, null]);

    grid.innerHTML = '';
    table.appendChild(tbody);
    grid.appendChild(table);
    grid.classList.add('range-grid-categorized');
    grid.dataset.categorized = 'true';
  }

  const normalizeComboLabel = (text) =>
    String(text || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, '')
      .trim()
      .toLowerCase();

  // Command text is stored in JP canonical tokens, then localized only for display.
  const COMMAND_CANONICAL_REPLACERS = [
    { jp: '4(タメ)', en: '4(Charge)' },
    { jp: '2(タメ)', en: '2(Charge)' },
    { jp: '投げ', en: 'Throw' },
  ];

  function localizeCommandForDisplay(text, lang) {
    let out = String(text || '');
    const active = lang || getComboLang();
    if (active !== 'en') return out;
    COMMAND_CANONICAL_REPLACERS.forEach((entry) => {
      out = out.split(entry.jp).join(entry.en);
    });
    return out;
  }

  function canonicalizeCommandForStorage(text) {
    let out = String(text || '');
    // Canonical Hold spacing matches button display: 236L Hold3.
    // Unspaced 236LHold3 is accepted and normalized to spaced form;
    // calc lookup strips spaces, so index tokens stay unspaced.
    out = out.replace(/([A-Za-z0-9])hold([23])?\b/gi, (_, pre = '', n = '') => `${pre} Hold${n || ''}`);
    COMMAND_CANONICAL_REPLACERS.forEach((entry) => {
      if (entry.jp === '投げ') {
        out = out.replace(/\bthrow\b/gi, entry.jp);
      } else {
        out = out.split(entry.en).join(entry.jp);
      }
    });
    return out;
  }

  function normalizeCanonicalTokenCase(text) {
    let out = String(text || '');
    out = out.replace(
      /(^|[^A-Za-z0-9_])(lp|mp|hp|lk|mk|hk|pp|kk|p|k|l|m|h|sp|auto|dp|di|dr|cr|bomb)(?=$|[^A-Za-z0-9_])/gi,
      (_, prefix = '', token = '') => `${prefix}${String(token).toUpperCase()}`,
    );
    out = out
      .replace(/\bjump\b/gi, 'Jump')
      .replace(/\bhold\s*(2|3)\b/gi, (_, n = '') => `Hold${n}`)
      .replace(/\bhold\b/gi, 'Hold')
      .replace(/\bany\b/gi, 'Any')
      .replace(/\bor\b/gi, 'or');
    return out;
  }

  function normalizeNotationDisplayStyle(raw) {
    const value = String(raw || '').trim().toLowerCase();
    if (NOTATION_DISPLAY_STYLES.has(value)) return value;
    return 'default';
  }

  function normalizeUiLayoutMode(raw) {
    const value = String(raw || '').trim().toLowerCase();
    if (UI_LAYOUT_MODES.has(value)) return value;
    return 'legacy';
  }

  const COMMAND_DISPLAY_TOKEN_REGEX = /((?:236236|214214|41236|63214|623|421|236|214|22|44|66)(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K)|4\(タメ\)|2\(タメ\)|360 360|360|236236|214214|41236|63214|623|421|236|214|22|44|66|[1-9](?:LP|MP|HP|LK|MK|HK|PP|KK|P|K)|LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H|SP|AUTO|DP|DI|DR|CR|BOMB|JUMP|HOLD(?:\s*[23]|[23])?|投げ)/gi;

  function mapTokenToStCrDisplay(token) {
    const raw = String(token || '');
    const upper = raw.toUpperCase();
    const motionAttack = upper.match(/^(236236|214214|41236|63214|623|421|236|214|22|44|66)(LP|MP|HP|LK|MK|HK|PP|KK|P|K)$/);
    if (motionAttack) {
      const motionMap = {
        '236236': 'qcfx2',
        '214214': 'qcbx2',
        '41236': 'hcf',
        '63214': 'hcb',
        '623': 'dp',
        '421': 'rdp',
        '236': 'qcf',
        '214': 'qcb',
        '22': 'dd',
        '44': 'backdash',
        '66': 'dash',
      };
      const motion = motionMap[motionAttack[1]] || motionAttack[1];
      return `${motion}.${motionAttack[2]}`;
    }
    const normal = upper.match(/^([1-9])?(LP|MP|HP|LK|MK|HK|PP|KK|P|K)$/);
    if (normal) {
      const dir = normal[1] || '5';
      const attack = normal[2];
      const prefixMap = {
        '5': 'st.',
        '2': 'cr.',
        '6': 'f.',
        '4': 'b.',
        '8': 'j.',
        '7': 'j.',
        '9': 'j.',
        '1': 'd/b.',
        '3': 'd/f.',
      };
      const prefix = prefixMap[dir];
      if (!prefix) return raw;
      return `${prefix}${attack}`;
    }
    if (raw === '投げ') return 'Throw';
    if (upper === 'JUMP') return 'j.';
    if (upper === '4(タメ)') return '[4]';
    if (upper === '2(タメ)') return '[2]';
    return raw;
  }

  function mapTokenToJpWordsDisplay(token) {
    const raw = String(token || '');
    const upper = raw.toUpperCase();
    const normal = upper.match(/^([1-9])?(LP|MP|HP|LK|MK|HK|PP|KK|P|K)$/);
    if (normal) {
      const dir = normal[1] || '5';
      const attack = normal[2];
      const attackMap = {
        LP: '弱P',
        MP: '中P',
        HP: '強P',
        LK: '弱K',
        MK: '中K',
        HK: '強K',
        PP: 'PP',
        KK: 'KK',
        P: 'P',
        K: 'K',
      };
      const prefixMap = {
        '5': '立',
        '2': '屈',
        '6': '前',
        '4': '後',
        '8': 'J',
        '7': 'J',
        '9': 'J',
        '1': '屈',
        '3': '屈',
      };
      const prefix = prefixMap[dir] || '';
      const body = attackMap[attack] || attack;
      return `${prefix}${body}`;
    }
    if (raw === '投げ' || upper === 'THROW') return '投げ';
    if (upper === 'JUMP') return 'ジャンプ';
    return raw;
  }

  function escapeForRegex(text) {
    return String(text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function applyCustomDisplayMappingsForInput(rawText) {
    const api = getNotationDictApi();
    if (!api || typeof api.getCustomDisplayRows !== 'function') return String(rawText || '');
    let out = String(rawText || '');
    let rows = [];
    try {
      rows = Array.isArray(api.getCustomDisplayRows()) ? api.getCustomDisplayRows() : [];
    } catch {
      rows = [];
    }
    if (!rows.length) return out;
    const mappings = [];
    rows.forEach((row) => {
      if (!row || typeof row !== 'object') return;
      const lmToken = String(row.lmToken || '').trim();
      if (!lmToken) return;
      const jp = String(row.jp || '').trim();
      const en = String(row.en || '').trim();
      if (jp && jp !== lmToken) mappings.push({ from: jp, to: lmToken });
      if (en && en !== lmToken) mappings.push({ from: en, to: lmToken });
    });
    if (!mappings.length) return out;

    const isProtectedInputAlias = (text) => {
      const value = String(text || '').trim();
      if (!value) return true;
      const upper = value.toUpperCase();
      if (/^(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H|SP|AUTO|JUMP|HOLD|ANY|THROW|投げ|DI|DR|CR|DP|OR)$/.test(upper)) return true;
      if (/^(?:[1-9]|22|44|66|236|214|623|421|41236|63214|236236|214214|360|720)$/.test(upper)) return true;
      if (/^(?:4\(タメ\)|2\(タメ\)|\[4\]|\[2\])$/i.test(value)) return true;
      if (/^(?:st|s|cr|c|j|jump|f|b)\.?(?:lp|mp|hp|lk|mk|hk|pp|kk|p|k)?$/i.test(value)) return true;
      return false;
    };

    mappings
      .sort((a, b) => b.from.length - a.from.length)
      .forEach((pair) => {
        const from = pair.from;
        const to = pair.to;
        if (!from) return;
        if (isProtectedInputAlias(from)) return;
        // Guard against stale custom display rows forcing utility tokens to directions
        // (e.g. "Jump" -> "8"), which breaks command intent.
        if (/^(?:j|jump)$/i.test(from) && /^[1-9]$/.test(String(to || '').trim())) return;
        const escaped = escapeForRegex(from);
        if (!escaped) return;
        const isAsciiWord = /^[A-Za-z0-9._/-]+$/.test(from);
        if (isAsciiWord) {
          out = out.replace(
            new RegExp(`(^|[^A-Za-z0-9_])${escaped}(?=$|[^A-Za-z0-9_])`, 'gi'),
            (_, prefix) => `${prefix}${to}`,
          );
        } else {
          out = out.replace(new RegExp(escaped, 'g'), to);
        }
      });
    return out;
  }

  function normalizeNotationUnknownRuleAction(value) {
    const action = String(value || '').trim().toLowerCase();
    if (action === 'ignore' || action === 'delete' || action === 'replace') return action;
    return '';
  }

  function normalizeNotationUnknownRuleKey(term) {
    return String(term || '').trim().toLowerCase();
  }

  function sanitizeNotationUnknownRules(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.entries(raw).forEach(([fallbackKey, value]) => {
      const source = value && typeof value === 'object' ? value : {};
      const term = String(source.term || fallbackKey || '').trim();
      const key = normalizeNotationUnknownRuleKey(term);
      if (!term || !key) return;
      const action = normalizeNotationUnknownRuleAction(source.action);
      if (!action) return;
      const replaceTo = action === 'replace'
        ? canonicalizeCommandForStorage(String(source.replaceTo || '').trim())
        : '';
      if (action === 'replace' && !replaceTo) return;
      out[key] = { term, action, replaceTo };
    });
    return out;
  }

  function loadNotationUnknownRules() {
    try {
      const raw = localStorage.getItem(NOTATION_UNKNOWN_RULES_KEY);
      if (!raw) {
        state.notationUnknownRules = {};
        return;
      }
      const parsed = JSON.parse(raw);
      state.notationUnknownRules = sanitizeNotationUnknownRules(parsed);
    } catch {
      state.notationUnknownRules = {};
    }
  }

  function saveNotationUnknownRules() {
    try {
      const payload = sanitizeNotationUnknownRules(state.notationUnknownRules || {});
      localStorage.setItem(NOTATION_UNKNOWN_RULES_KEY, JSON.stringify(payload));
      state.notationUnknownRules = payload;
    } catch { }
  }

  function getNotationUnknownRule(term) {
    const key = normalizeNotationUnknownRuleKey(term);
    if (!key) return null;
    const rules = state.notationUnknownRules && typeof state.notationUnknownRules === 'object'
      ? state.notationUnknownRules
      : {};
    return rules[key] || null;
  }

  function setNotationUnknownRule(term, action, replaceTo = '') {
    const text = String(term || '').trim();
    const key = normalizeNotationUnknownRuleKey(text);
    if (!text || !key) return;
    const normalizedAction = normalizeNotationUnknownRuleAction(action);
    if (!normalizedAction) {
      if (state.notationUnknownRules && typeof state.notationUnknownRules === 'object') {
        delete state.notationUnknownRules[key];
      }
      saveNotationUnknownRules();
      return;
    }
    const normalizedReplaceTo = normalizedAction === 'replace'
      ? canonicalizeCommandForStorage(String(replaceTo || '').trim())
      : '';
    if (normalizedAction === 'replace' && !normalizedReplaceTo) {
      if (state.notationUnknownRules && typeof state.notationUnknownRules === 'object') {
        delete state.notationUnknownRules[key];
      }
      saveNotationUnknownRules();
      return;
    }
    if (!state.notationUnknownRules || typeof state.notationUnknownRules !== 'object') {
      state.notationUnknownRules = {};
    }
    state.notationUnknownRules[key] = {
      term: text,
      action: normalizedAction,
      replaceTo: normalizedReplaceTo,
    };
    saveNotationUnknownRules();
  }

  function replaceAliasInInputText(sourceText, alias, toText, onReplace = null) {
    const from = String(alias || '').trim();
    if (!from) return String(sourceText || '');
    const to = String(toText != null ? toText : '');
    const escaped = escapeForRegex(from);
    if (!escaped) return String(sourceText || '');
    const applyTrace = (matchedValue) => {
      if (typeof onReplace === 'function') onReplace(String(matchedValue || from), to);
    };
    const isAsciiWord = /^[A-Za-z0-9._/+:-]+$/.test(from);
    const hasWordChar = /[A-Za-z0-9_]/.test(from);
    const useWordBoundary = isAsciiWord && hasWordChar;
    if (useWordBoundary) {
      return String(sourceText || '').replace(
        new RegExp(`(^|[^A-Za-z0-9_])${escaped}(?=$|[^A-Za-z0-9_])`, 'gi'),
        (matched, prefix = '') => {
          const core = matched.slice(String(prefix).length) || from;
          applyTrace(core);
          return `${prefix}${to}`;
        },
      );
    }
    return String(sourceText || '').replace(new RegExp(escaped, 'g'), (matched) => {
      applyTrace(matched);
      return to;
    });
  }

  function applyNotationUnknownRulesToInput(rawText, onReplace = null) {
    const resolveDeletionReplacement = (term) => {
      const token = String(term || '').trim();
      // Keep token boundaries when removing "+" so recognized parts
      // (e.g. 214 and HP) do not collapse into harder-to-parse forms.
      if (/^\+$/.test(token) || /^plus$/i.test(token)) return ' ';
      return '';
    };

    let out = String(rawText || '');
    const rules = state.notationUnknownRules && typeof state.notationUnknownRules === 'object'
      ? state.notationUnknownRules
      : {};
    const entries = Object.values(rules)
      .map((item) => ({
        term: String(item && item.term ? item.term : '').trim(),
        action: normalizeNotationUnknownRuleAction(item && item.action),
        replaceTo: canonicalizeCommandForStorage(String(item && item.replaceTo ? item.replaceTo : '').trim()),
      }))
      .filter((item) => item.term && item.action)
      .sort((a, b) => b.term.length - a.term.length);
    entries.forEach((entry) => {
      if (entry.action === 'ignore') return;
      if (entry.action === 'replace' && !entry.replaceTo) return;
      const to = entry.action === 'delete'
        ? resolveDeletionReplacement(entry.term)
        : entry.replaceTo;
      out = replaceAliasInInputText(out, entry.term, to, onReplace);
    });
    return out;
  }

  function shouldSuppressUnknownNotationTerm(term) {
    const rule = getNotationUnknownRule(term);
    if (!rule) return false;
    const action = normalizeNotationUnknownRuleAction(rule.action);
    return action === 'ignore' || action === 'delete' || action === 'replace';
  }

  function normalizeDisplayCommandInput(rawText, options = {}) {
    const useCustomDisplay = !(options && options.applyCustomDisplay === false);
    const useUnknownRules = !(options && options.applyUnknownRules === false);
    const replacementTrace = Array.isArray(options && options.replacementTrace)
      ? options.replacementTrace
      : null;
    const pushReplacementTrace = (from, to) => {
      if (!replacementTrace) return;
      const fromText = String(from || '').trim();
      const toText = canonicalizeCommandForStorage(String(to || '').trim());
      if (!fromText || !toText) return;
      if (fromText.toLowerCase() === toText.toLowerCase()) return;
      replacementTrace.push({ from: fromText, to: toText });
    };
    const traceReplace = (regex, replacer) => {
      out = out.replace(regex, (...args) => {
        const matched = String(args[0] || '');
        const replaced = String(replacer(...args) || '');
        if (replaced && replaced !== matched) {
          pushReplacementTrace(matched, replaced);
        }
        return replaced || matched;
      });
    };
    let out = String(rawText || '').replace(/\u00a0/g, ' ');
    if (useCustomDisplay) {
      out = applyCustomDisplayMappingsForInput(out);
    }
    if (useUnknownRules) {
      out = applyNotationUnknownRulesToInput(out, (from, to) => {
        pushReplacementTrace(from, to);
      });
    }
    // Keep comma/xx handling in notation controls instead of forcing defaults here.
    const attackTokens = '(LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H|SP|AUTO|Auto)';
    const jpAttackTokens = '(?:弱P|中P|強P|弱K|中K|強K|PP|KK|P|K)';
    const toUpper = (value) => String(value || '').toUpperCase();

    // Recover canonical input from st./cr. style display.
    traceReplace(new RegExp(`\\bqcfx2\\.\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `236236${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bqcbx2\\.\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `214214${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bqcf\\.\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `236${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bqcb\\.\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `214${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bhcf\\.\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `41236${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bhcb\\.\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `63214${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bdp\\.\\s*${attackTokens}\\b`, 'gi'), (full, atk) => (
      /^\s*DP\./.test(String(full || ''))
        ? `DP.${toUpper(atk)}`
        : `623${toUpper(atk)}`
    ));
    traceReplace(new RegExp(`\\brdp\\.\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `421${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bdd\\.\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `22${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bd\\/b\\.\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `1${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bd\\/f\\.\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `3${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bst\\.\\s*${attackTokens}\\b`, 'gi'), (_, atk) => toUpper(atk));
    traceReplace(new RegExp(`\\bcr\\.\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `2${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bf\\.\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `6${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bb\\.\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `4${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bj\\.\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `Jump ${toUpper(atk)}`);
    // Support compact jump notation without separators (e.g. JumpHK, JUMPHP).
    traceReplace(new RegExp(`\\bjump\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `Jump ${toUpper(atk)}`);
    // Also support + attack suffix forms commonly used in imports (qcb+hp, dp+lp, etc.).
    traceReplace(new RegExp(`\\bqcf\\s*\\+\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `236+${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bqcb\\s*\\+\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `214+${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bhcf\\s*\\+\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `41236+${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bhcb\\s*\\+\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `63214+${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bdp\\s*\\+\\s*${attackTokens}\\b`, 'gi'), (full, atk) => (
      /^\s*DP\s*\+/.test(String(full || ''))
        ? `DP+${toUpper(atk)}`
        : `623+${toUpper(atk)}`
    ));
    traceReplace(new RegExp(`\\bsrk\\s*\\+\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `623+${toUpper(atk)}`);
    traceReplace(new RegExp(`\\brdp\\s*\\+\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `421+${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bdd\\s*\\+\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `22+${toUpper(atk)}`);
    // Compound diagonals must be normalized before generic f+/b+ rules.
    traceReplace(new RegExp(`\\bd\\s*\\/\\s*f\\s*\\+\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `3+${toUpper(atk)}`);
    traceReplace(new RegExp(`\\bd\\s*\\/\\s*b\\s*\\+\\s*${attackTokens}\\b`, 'gi'), (_, atk) => `1+${toUpper(atk)}`);
    traceReplace(/\bd\s*\/\s*f\b/gi, () => '3');
    traceReplace(/\bd\s*\/\s*b\b/gi, () => '1');
    // Numeric diagonal shorthand aliases sometimes found in imports.
    traceReplace(/\b2\s*\/\s*6\b/gi, () => '3');
    traceReplace(/\b2\s*\/\s*4\b/gi, () => '1');
    // Shorthand directional + attack forms (e.g. d+pp, f+p).
    traceReplace(/\bd\s*\+\s*/gi, () => '2+');
    traceReplace(/\bf\s*\+\s*/gi, () => '6+');
    traceReplace(/\bb\s*\+\s*/gi, () => '4+');
    traceReplace(/\bu\s*\+\s*/gi, () => '8+');
    // Common lowercase attack aliases.
    traceReplace(/\bpp\b/gi, () => 'PP');
    traceReplace(/\bkk\b/gi, () => 'KK');
    // Bare motion aliases that should normalize even without explicit attack suffix.
    traceReplace(/\bqcfx2\b/gi, () => '236236');
    traceReplace(/\bqcbx2\b/gi, () => '214214');
    // Numeric x2 aliases.
    traceReplace(/\b236x2\b/gi, () => '236236');
    traceReplace(/\b214x2\b/gi, () => '214214');
    traceReplace(/\bqcf\b/gi, () => '236');
    traceReplace(/\bqcb\b/gi, () => '214');
    traceReplace(/\bhcf\b/gi, () => '41236');
    traceReplace(/\bhcb\b/gi, () => '63214');
    traceReplace(/\bsrk\b/gi, () => '623');
    traceReplace(/\bdp\b/gi, (m) => (m === 'DP' ? 'DP' : '623'));
    traceReplace(/\brdp\b/gi, () => '421');
    traceReplace(/\bdd\b/gi, () => '22');
    traceReplace(/\bbackdash\b/gi, () => '44');
    traceReplace(/\bdash\b/gi, () => '66');
    // Single-letter direction aliases.
    traceReplace(/\bd\b/gi, () => '2');
    traceReplace(/\bf\b/gi, () => '6');
    traceReplace(/\bb\b/gi, () => '4');
    traceReplace(/\bu\b/gi, () => '8');
    traceReplace(/\bj\.(?!\s*(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K)\b)/gi, () => 'Jump');
    traceReplace(/\bjump\b/gi, () => 'Jump');

    // Recover canonical input from JP words display (立/屈 style).
    const jpAttackMap = {
      '弱P': 'LP',
      '中P': 'MP',
      '強P': 'HP',
      '弱K': 'LK',
      '中K': 'MK',
      '強K': 'HK',
      PP: 'PP',
      KK: 'KK',
      P: 'P',
      K: 'K',
    };
    const replaceJpPrefix = (prefix, digit) => {
      const rx = new RegExp(`${prefix}(${jpAttackTokens})`, 'g');
      out = out.replace(rx, (_, atk) => `${digit}${jpAttackMap[atk] || atk}`);
    };
    for (let i = 0; i < 4; i += 1) {
      const before = out;
      out = out.replace(new RegExp(`(?:立|屈|前|後|J){2,}(?=${jpAttackTokens})`, 'g'), (m) => m.charAt(0));
      replaceJpPrefix('立', '');
      replaceJpPrefix('屈', '2');
      replaceJpPrefix('前', '6');
      replaceJpPrefix('後', '4');
      replaceJpPrefix('J', 'Jump ');
      if (out === before) break;
    }
    out = out.replace(/ジャンプ/g, 'Jump');

    return out;
  }

  function isCanonicalCommandLike(text) {
    const source = String(text || '').trim();
    if (!source) return true;
    const stripped = source
      .replace(/\s+/g, '')
      .replace(
        /(236236|214214|41236|63214|623|421|236|214|66|44|22|360|4\(タメ\)|2\(タメ\)|[1-9]|LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H|SP|AUTO|DP|DI|DR|CR|Bomb|Jump|Hold(?:\s*[23]|[23])?|Any|or|投げ|xx|XX|>|,|\+|-|\[|\]|\(|\)|\/)+/gi,
        '',
      );
    return stripped.length === 0;
  }

  function getCustomDisplayForLmToken(lmToken, lang) {
    const api = getNotationDictApi();
    if (!api || typeof api.getCustomDisplayForLM !== 'function') return '';
    const token = canonicalizeCommandForStorage(String(lmToken || '')).trim();
    try {
      const display = String(api.getCustomDisplayForLM(token, lang) || '').trim();
      // Guard against stale overrides that collapse utility tokens to directions.
      if (/^jump$/i.test(token) && /^[1-9]$/.test(display)) return '';
      return display;
    } catch {
      return '';
    }
  }

  function applyNotationDisplayStyleToCommand(text, style, lang = 'jp') {
    const canonical = canonicalizeCommandForStorage(normalizeDisplayCommandInput(text, { applyUnknownRules: false }));
    const mode = normalizeNotationDisplayStyle(style);
    if (!canonical) return canonical;
    let usedCustom = false;
    let out = canonical.replace(COMMAND_DISPLAY_TOKEN_REGEX, (token) => {
      const custom = getCustomDisplayForLmToken(token, lang);
      if (custom) {
        usedCustom = true;
        return custom;
      }
      if (mode === 'stcr') return mapTokenToStCrDisplay(token);
      if (mode === 'jp_words') return mapTokenToJpWordsDisplay(token);
      return token;
    });
    if (mode === 'default' && !usedCustom) return canonical;
    out = out.replace(/\bj\.\s+(LP|MP|HP|LK|MK|HK|PP|KK|P|K)\b/gi, (m, atk) => `j.${String(atk || '').toUpperCase()}`);
    out = out.replace(/ジャンプ\s*(弱P|中P|強P|弱K|中K|強K|PP|KK|P|K)/g, (_, atk) => `J${atk}`);
    return out;
  }

  function formatCommandForDisplay(text, lang, styleOverride = '') {
    const active = lang || getComboLang();
    const style = normalizeNotationDisplayStyle(styleOverride || (state && state.notationDisplayStyle));
    const styled = applyNotationDisplayStyleToCommand(text, style, active);
    // Keep utility token readable in command text while preserving canonical parsing.
    return localizeCommandForDisplay(styled, active).replace(/\bAUTO\b/g, 'Auto');
  }

  function getNotationDictApi() {
    return window.LMNotationDict && typeof window.LMNotationDict === 'object'
      ? window.LMNotationDict
      : null;
  }

  const CANONICAL_TOKEN_PROTECT_REGEX = /(?:236236|214214|41236|63214|623|421|236|214|66|44|22|360|4\(タメ\)|2\(タメ\)|[1-9](?:LP|MP|HP|LK|MK|HK|PP|KK|P|K)?|(?<![A-Za-z])(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H|SP|AUTO|DP|DI|DR|CR|Bomb|Jump|Hold(?:\s*[23]|[23])?|Any|or|xx)(?![A-Za-z])|投げ|>>|>|\+|-|\/)/gi;
  const CANONICAL_ATTACK_TOKEN_REGEX = /\b(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H|SP|AUTO|DP|DI|DR|CR)\b/gi;
  const CANONICAL_PLACEHOLDER_REGEX = /__LMTOK_(\d+)__/g;

  function protectCanonicalTokens(text) {
    const source = String(text || '');
    const tokens = [];
    const protectedText = source.replace(CANONICAL_TOKEN_PROTECT_REGEX, (match) => {
      const id = tokens.length;
      tokens.push(match);
      return `__LMTOK_${id}__`;
    });
    return { protectedText, tokens };
  }

  function restoreCanonicalTokens(text, tokens) {
    if (!tokens || !tokens.length) return String(text || '');
    return String(text || '').replace(CANONICAL_PLACEHOLDER_REGEX, (full, idxText) => {
      const idx = Number(idxText);
      if (!Number.isFinite(idx) || idx < 0 || idx >= tokens.length) return full;
      return tokens[idx];
    });
  }

  function countCanonicalAttackTokens(text) {
    const hit = String(text || '').match(CANONICAL_ATTACK_TOKEN_REGEX);
    return hit ? hit.length : 0;
  }

  function dedupeReplacementPairs(pairs) {
    const src = Array.isArray(pairs) ? pairs : [];
    const seen = new Set();
    const out = [];
    src.forEach(pair => {
      const from = String(pair && pair.from ? pair.from : '').trim();
      const to = canonicalizeCommandForStorage(String(pair && pair.to ? pair.to : '').trim());
      if (!from || !to) return;
      if (from.toLowerCase() === to.toLowerCase()) return;
      const key = `${from.toLowerCase()}=>${to.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ from, to });
    });
    return out;
  }

  async function ensureNotationDictionaryLoaded() {
    const api = getNotationDictApi();
    if (!api || typeof api.ensureNotationDefaultsLoaded !== 'function') {
      return false;
    }
    try {
      await api.ensureNotationDefaultsLoaded();
      return true;
    } catch {
      return false;
    }
  }

  function normalizeCommandWithNotation(rawText, unknownCollector = null, options = {}) {
    const api = getNotationDictApi();
    const preReplacements = dedupeReplacementPairs(options && options.preReplacements);
    let normalized = typeof (options && options.baseNormalized) === 'string'
      ? normalizeCanonicalTokenCase(canonicalizeCommandForStorage(options.baseNormalized))
      : normalizeCanonicalTokenCase(canonicalizeCommandForStorage(normalizeDisplayCommandInput(String(rawText || ''), { applyCustomDisplay: false })));
    let unknown = [];
    let replacements = preReplacements.slice();
    if (api && typeof api.normalizeCommandText === 'function') {
      const baseAttackCount = countCanonicalAttackTokens(normalized);
      const protectedState = protectCanonicalTokens(normalized);
      const result = api.normalizeCommandText(protectedState.protectedText);
      if (result && typeof result === 'object') {
        if (typeof result.normalizedText === 'string') {
          normalized = restoreCanonicalTokens(result.normalizedText, protectedState.tokens);
        }
        if (Array.isArray(result.unknown)) {
          unknown = result.unknown
            .map((term) => String(term || '').trim())
            // Drop placeholder-derived artifacts before restore.
            .filter((term) => term && !/__LMTOK_\d+__/i.test(term))
            .map((term) => restoreCanonicalTokens(term, protectedState.tokens))
            // Keep only genuinely unknown pieces (e.g. bloom), not canonical tokens.
            .filter((term) => {
              const value = String(term || '').trim();
              if (!value) return false;
              // Drop malformed aggregate artifacts (full command chunks).
              if (/[>\s,+\-\/()]/.test(value)) return false;
              return !isCanonicalCommandLike(value);
            });
        }
        if (Array.isArray(result.replacements)) {
          const notationReplacements = result.replacements
            .map((pair) => ({
              rawFrom: String(pair && pair.from ? pair.from : ''),
              rawTo: String(pair && pair.to ? pair.to : ''),
            }))
            // Drop placeholder-derived artifacts before restore.
            .filter((pair) => pair.rawFrom && pair.rawTo && !/__LMTOK_\d+__/i.test(pair.rawFrom) && !/__LMTOK_\d+__/i.test(pair.rawTo))
            .map((pair) => ({
              from: restoreCanonicalTokens(pair.rawFrom, protectedState.tokens),
              to: restoreCanonicalTokens(pair.rawTo, protectedState.tokens),
            }))
            .filter((pair) => pair.from && pair.to && !/__LMTOK_\d+__/i.test(pair.from) && !/__LMTOK_\d+__/i.test(pair.to));
          replacements = dedupeReplacementPairs([...(preReplacements || []), ...notationReplacements]);
        }
      }
      const normalizedAttackCount = countCanonicalAttackTokens(normalized);
      if (baseAttackCount > 0 && normalizedAttackCount < baseAttackCount) {
        // If dictionary replacement reduced already-canonical attack tokens, keep the protected base.
        normalized = restoreCanonicalTokens(protectedState.protectedText, protectedState.tokens);
        unknown = [];
        replacements = preReplacements.slice();
      }
    }
    if (unknown.length) {
      unknown = unknown.filter((term) => !shouldSuppressUnknownNotationTerm(term));
    }
    if (unknownCollector && unknown.length) {
      unknown.forEach((term) => unknownCollector.add(term));
    }
    return {
      canonical: normalizeCanonicalTokenCase(canonicalizeCommandForStorage(normalized)),
      unknown,
      replacements,
    };
  }

  function normalizeCommandForStorage(rawText, unknownCollector = null, options = {}) {
    const preReplacements = [];
    const base = normalizeCanonicalTokenCase(canonicalizeCommandForStorage(
      normalizeDisplayCommandInput(String(rawText || ''), {
        applyCustomDisplay: false,
        replacementTrace: preReplacements,
      }),
    ));
    const normalizedPreReplacements = dedupeReplacementPairs(preReplacements);
    const applyNotation = options && options.applyNotation === false ? false : true;
    if (!applyNotation) {
      return { canonical: base, unknown: [], replacements: normalizedPreReplacements };
    }
    if (isCanonicalCommandLike(base)) {
      return { canonical: base, unknown: [], replacements: normalizedPreReplacements };
    }
    return normalizeCommandWithNotation(rawText, unknownCollector, {
      baseNormalized: base,
      preReplacements: normalizedPreReplacements,
    });
  }

  function normalizeButtonsForStorage(rawText, unknownCollector = null, options = {}) {
    return normalizeCommandForStorage(rawText, unknownCollector, options).canonical;
  }

  function notifyNotationUnknown(terms) {
    if (!terms || !terms.size) return;
    const list = Array.from(terms).slice(0, 8);
    const suffix = terms.size > list.length ? ' ...' : '';
    showExportToast(comboMsg('import_notation_partial', { items: `${list.join(', ')}${suffix}` }), false, { dim: false });
  }

  function resetNotationImportPreview() {
    state.notationImportPreview = {
      total: 0,
      rows: [],
      importedAt: 0,
      source: '',
      mode: '',
    };
  }

  function recordNotationImportPreview(rawCommand, normalizedResult) {
    if (!state.notationImportPreview || typeof state.notationImportPreview !== 'object') {
      resetNotationImportPreview();
    }
    const preview = state.notationImportPreview;
    preview.source = 'import';
    preview.mode = '';
    const raw = String(rawCommand || '').trim();
    const canonical = String((normalizedResult && normalizedResult.canonical) || '').trim();
    if (!raw && !canonical) return;
    preview.total += 1;
    preview.importedAt = Date.now();
    if (!Array.isArray(preview.rows)) preview.rows = [];
    if (preview.rows.length >= 120) return;
    const replacements = Array.isArray(normalizedResult && normalizedResult.replacements)
      ? normalizedResult.replacements
      : [];
    const unknown = Array.isArray(normalizedResult && normalizedResult.unknown)
      ? normalizedResult.unknown
      : [];
    const replacementSummary = replacements.map((pair) => {
      if (!pair || typeof pair !== 'object') return '';
      const from = String(pair.from || '').trim();
      const to = canonicalizeCommandForStorage(String(pair.to || '').trim());
      if (!from || !to) return '';
      return `${from} -> ${to}`;
    }).filter(Boolean);
    preview.rows.push({
      index: preview.total,
      raw,
      canonical,
      replacementSummary,
      unknown,
    });
  }

  function buildNotationPreviewFromExistingCombos() {
    resetNotationImportPreview();
    state.notationImportPreview.source = 'existing';
    state.notationImportPreview.mode = state.controlMode || 'classic';
    const allCombos = Array.isArray(state.combos) ? state.combos : [];
    const combos = filterCombosByMode(allCombos, 'current');
    const unknown = new Set();
    let count = 0;
    combos.forEach((combo) => {
      const rawCommand = String(combo && combo.command ? combo.command : '').trim();
      if (!rawCommand) return;
      const normalized = normalizeCommandForStorage(rawCommand, unknown);
      recordNotationImportPreview(rawCommand, normalized);
      count += 1;
    });
    return { count, unknown };
  }

  const COMBO_HEADER_LOOKUP = (() => {
    const map = new Map();
    COMBO_HEADER_ENTRIES.forEach((entry) => {
      map.set(normalizeComboLabel(entry.jp), entry);
      map.set(normalizeComboLabel(entry.en.replace(/<br\s*\/?>/gi, '')), entry);
    });
    return map;
  })();

  const COMBO_HEADER_HINT_DIRECT = (() => {
    const map = new Map();
    const pairs = [
      ['コンボ', 'combo'],
      ['combo', 'combo'],
      ['条件', 'conditions'],
      ['conditions', 'conditions'],
      ['操作方法', 'control_mode'],
      ['controls', 'control_mode'],
      ['control', 'control_mode'],
      ['距離', 'distance'],
      ['distance', 'distance'],
      ['位置', 'position'],
      ['position', 'position'],
      ['カウンター', 'counter'],
      ['counter', 'counter'],
      ['bo/スタン', 'bo_stun'],
      ['bo/stun', 'bo_stun'],
      ['最小dゲージ', 'drive_req'],
      ['mindgauge', 'drive_req'],
      ['最小saゲージ', 'sa_req'],
      ['minsagauge', 'sa_req'],
      ['対応キャラ', 'vs_character'],
      ['oppcharacter', 'vs_character'],
      ['特殊条件', 'special'],
      ['specialconditions', 'special'],
      ['ダメージ', 'damage'],
      ['damage', 'damage'],
      ['ジャスパ後', 'damage_jp'],
      ['afterjustparry', 'damage_jp'],
      ['boガード時', 'damage_bo_guard'],
      ['boblock', 'damage_bo_guard'],
      ['c', 'damage_counter'],
      ['pc', 'damage_punish'],
      ['c/pc', 'damage_punish'],
      ['通常(毒)', 'damage_poison_normal'],
      ['normal(poison)', 'damage_poison_normal'],
      ['c(毒)', 'damage_poison_counter'],
      ['c(poison)', 'damage_poison_counter'],
      ['pc(毒)', 'damage_poison_punish'],
      ['pc(poison)', 'damage_poison_punish'],
      ['c/pc(毒)', 'damage_poison_punish'],
      ['c/pc(poison)', 'damage_poison_punish'],
      ['通常(ca)', 'damage_normal_ca'],
      ['normal(ca)', 'damage_normal_ca'],
      ['c(ca)', 'damage_counter_ca'],
      ['pc(ca)', 'damage_punish_ca'],
      ['c(毒/ca)', 'damage_poison_counter_ca'],
      ['c(poison/ca)', 'damage_poison_counter_ca'],
      ['pc(毒/ca)', 'damage_poison_punish_ca'],
      ['pc(poison/ca)', 'damage_poison_punish_ca'],
      ['c/pc(ca)', 'damage_punish_ca'],
      ['通常(毒/ca)', 'damage_poison_normal_ca'],
      ['normal(poison/ca)', 'damage_poison_normal_ca'],
      ['c/pc(毒/ca)', 'damage_poison_punish_ca'],
      ['c/pc(poison/ca)', 'damage_poison_punish_ca'],
      ['dゲージ削り', 'd_gauge_chip'],
      ['dgaugedamage', 'd_gauge_chip'],
      ['ガード時', 'd_guard'],
      ['blocked', 'd_guard'],
      ['dゲージ増減', 'd_delta'],
      ['dgaugeδ', 'd_delta'],
      ['dgaugedelta', 'd_delta'],
      ['dゲージ効率', 'd_eff'],
      ['dgaugeeff.', 'd_eff'],
      ['dgaugeeff', 'd_eff'],
      ['saゲージ増減', 'sa_delta'],
      ['sagaugeδ', 'sa_delta'],
      ['sagaugedelta', 'sa_delta'],
      ['運びヒット時', 'carry'],
      ['carryonhit', 'carry'],
      ['コンボ後距離ヒット時', 'end_distance'],
      ['enddistonhit', 'end_distance'],
      ['フレーム差ヒット時', 'frame_adv'],
      ['frameadvonhit', 'frame_adv'],
      ['相手状態', 'opponent_state'],
      ['oppstate', 'opponent_state'],
      ['opponentstate', 'opponent_state'],
      ['入替', 'side_switch'],
      ['sideswitch', 'side_switch'],
      ['詐欺飛び', 'safe_jump'],
      ['safejump', 'safe_jump'],
      ['割込', 'interrupt'],
      ['interrupt', 'interrupt'],
      ['重ね', 'oki'],
      ['meaty', 'oki'],
      ['自分', 'd_delta_self'],
      ['self', 'd_delta_self'],
      ['相手', 'd_delta_opp'],
      ['opp', 'd_delta_opp'],
      ['ver.', 'version'],
      ['ver', 'version'],
    ];
    pairs.forEach(([label, key]) => map.set(normalizeComboLabel(label), key));
    return map;
  })();

  function getComboHeaderHintKey(labelText, groupText) {
    const label = normalizeComboLabel(String(labelText || '').replace(/[▲▼△▽▴▾]/g, ''));
    if (!label) return '';
    const group = normalizeComboLabel(String(groupText || '').replace(/[▲▼△▽▴▾]/g, ''));
    if (label === '通常' || label === 'normal') {
      if (group === 'ダメージ' || group === 'damage') return 'damage_normal';
      if (group === 'dゲージ削り' || group === 'dgaugedamage') return 'd_normal';
    }
    if (label === 'c') return group === 'ダメージ' || group === 'damage' ? 'damage_counter' : '';
    if (label === 'pc') {
      if (group === 'ダメージ' || group === 'damage') return 'damage_punish';
      if (group === 'dゲージ削り' || group === 'dgaugedamage') return 'd_pc';
      return '';
    }
    if (label === '自分' || label === 'self') {
      if (group === 'dゲージ増減' || group === 'dgaugeδ' || group === 'dgaugedelta') return 'd_delta_self';
      if (group === 'saゲージ増減' || group === 'sagaugeδ' || group === 'sagaugedelta') return 'sa_delta_self';
    }
    if (label === '相手' || label === 'opp') {
      if (group === 'dゲージ増減' || group === 'dgaugeδ' || group === 'dgaugedelta') return 'd_delta_opp';
      if (group === 'saゲージ増減' || group === 'sagaugeδ' || group === 'sagaugedelta') return 'sa_delta_opp';
    }
    const direct = COMBO_HEADER_HINT_DIRECT.get(label);
    if (direct === 'd_delta_self' && (group === 'saゲージ増減' || group === 'sagaugeδ' || group === 'sagaugedelta')) return 'sa_delta_self';
    if (direct === 'd_delta_opp' && (group === 'saゲージ増減' || group === 'sagaugeδ' || group === 'sagaugedelta')) return 'sa_delta_opp';
    if (direct === 'version') return '';
    return direct || '';
  }

  function applyComboHeaderTooltips(table, lang) {
    if (!table) return;
    const active = lang || getComboLang();
    const hints = (COMBO_I18N[active] && COMBO_I18N[active].header_hints) || {};
    const thead = table.tHead || table.querySelector('thead');
    if (!thead || !thead.rows.length) return;
    const row1 = thead.rows[0];
    const row2 = thead.rows[1] || null;
    let cellPositions = null;
    if (row1 && row2) {
      const matrix = buildCellMatrixFromRows([row1, row2], { table });
      cellPositions = matrix && matrix.cellPositions ? matrix.cellPositions : null;
    }
    const resolveGroupText = (cell, row) => {
      if (row !== row2 || !row1) return '';
      if (cell.dataset && cell.dataset.baseGroup) return cell.dataset.baseGroup;
      if (!cellPositions) return '';
      const pos = cellPositions.get(cell);
      if (!pos) return '';
      const groupCell = Array.from(row1.cells).find((headCell) => {
        const groupPos = cellPositions.get(headCell);
        if (!groupPos) return false;
        return pos.col >= groupPos.col && pos.col <= groupPos.col + groupPos.colspan - 1;
      });
      return groupCell ? groupCell.textContent : '';
    };
    [row1, row2].filter(Boolean).forEach((row) => {
      Array.from(row.cells).forEach((cell) => {
        const key = getComboHeaderHintKey(cell.textContent || '', resolveGroupText(cell, row));
        const hint = key ? (hints[key] || '') : '';
        if (hint) cell.setAttribute('title', hint);
        else cell.removeAttribute('title');
      });
    });
  }

  function getComboLang() {
    return document.body.getAttribute('data-lang') || 'jp';
  }

  function comboT(path, lang) {
    const active = lang || getComboLang();
    const root = COMBO_I18N[active] || COMBO_I18N.jp;
    return path.split('.').reduce((acc, key) => (acc && acc[key] != null ? acc[key] : null), root);
  }

  function comboMsg(key, params = null, lang) {
    const base = comboT(`messages.${key}`, lang) || key;
    if (!params || typeof params !== 'object') return base;
    return Object.keys(params).reduce((text, token) => {
      const value = params[token] == null ? '' : String(params[token]);
      return text.replaceAll(`{${token}}`, value);
    }, base);
  }

  function comboValueLabel(key, fallback, lang) {
    return comboT(`values.${key}`, lang) || fallback;
  }

  const FIELD_ORDER = [
    'control_mode',
    'distance',
    'position',
    'counter_type',
    'bo_state',
    'drive_req',
    'sa_req',
    'vs_character',
    'special_condition',
    'damage_jp',
    'damage_bo_guard',
    'damage_normal',
    'damage_counter',
    'damage_punish',
    'damage_normal_ca',
    'damage_counter_ca',
    'damage_punish_ca',
    'damage_poison_normal',
    'damage_poison_counter',
    'damage_poison_punish',
    'damage_poison_normal_ca',
    'damage_poison_counter_ca',
    'damage_poison_punish_ca',
    'd_guard',
    'd_normal',
    'd_pc',
    'drive_delta',
    'drive_delta_opponent',
    'drive_efficiency',
    'sa_delta',
    'sa_delta_opponent',
    'carry_distance',
    'end_distance',
    'frame_adv',
    'opponent_state',
    'safe_jump',
    'side_switch',
    'interrupt',
    'oki',
  ];
  const AUTOSAVE_HEAVY_COMBO_THRESHOLD = 120;
  const AUTOSAVE_HEAVY_DELAY_MS = AUTOSAVE_DELAY_MS;
  const AUTOSAVE_HEAVY_COMMIT_INTERVAL_MS = AUTOSAVE_DELAY_MS;

  const NUMERIC_FIELDS = new Set([
    'drive_req',
    'sa_req',
    'damage_jp',
    'damage_bo_guard',
    'damage_normal',
    'damage_counter',
    'damage_punish',
    'damage_poison_normal',
    'damage_poison_counter',
    'damage_poison_punish',
    'damage_normal_ca',
    'damage_counter_ca',
    'damage_punish_ca',
    'damage_poison_normal_ca',
    'damage_poison_counter_ca',
    'damage_poison_punish_ca',
    'd_guard',
    'd_normal',
    'd_pc',
    'drive_delta',
    'drive_delta_opponent',
    'drive_efficiency',
    'sa_delta',
    'sa_delta_opponent',
    'carry_distance',
    'end_distance',
    'frame_adv',
  ]);

  const COMBO_COMPARE_MAX = 4;
  const COMBO_COMPARE_TABLE_FIELDS = [
    'command',
    'buttons',
    'combo_notes',
    'tags',
    'game_version',
    ...FIELD_ORDER,
  ];
  const COMPARE_RANK_LOWER_IS_BETTER = new Set([
    'drive_req',
    'sa_req',
    'd_guard',
    'd_normal',
    'd_pc',
  ]);

  const XLSX_MAP_ALL_FIELDS = [
    'command',
    'buttons',
    'combo_notes',
    'frame_meter',
    'game_version',
    ...FIELD_ORDER,
  ];

  const XLSX_MAP_LAYOUT_FIELDS = [
    'command',
    'control_mode',
    'distance',
    'position',
    'counter_type',
    'bo_state',
    'drive_req',
    'sa_req',
    'vs_character',
    'special_condition',
    'damage_jp',
    'damage_bo_guard',
    'damage_normal',
    'damage_punish',
    'damage_normal_ca',
    'damage_punish_ca',
    'damage_poison_normal',
    'damage_poison_punish',
    'damage_poison_normal_ca',
    'damage_poison_punish_ca',
    'd_guard',
    'd_normal',
    'd_pc',
    'drive_delta',
    'drive_delta_opponent',
    'drive_efficiency',
    'sa_delta',
    'sa_delta_opponent',
    'carry_distance',
    'end_distance',
    'frame_adv',
    'opponent_state',
    'safe_jump',
    'side_switch',
    'interrupt',
    'oki',
    'game_version',
    'buttons',
    'combo_notes',
    'frame_meter',
  ];

  const XLSX_MAP_NONE_VALUE = '';

  const XLSX_FIELD_LABELS = {
    command: { jp: 'コマンド', en: 'Command' },
    buttons: { jp: 'ボタン', en: 'Buttons' },
    tags: { jp: 'タグ', en: 'Tags' },
    combo_notes: { jp: '備考', en: 'Notes' },
    frame_meter: { jp: 'フレームメーター', en: 'Frame Meter' },
    game_version: { jp: 'Ver.', en: 'Ver.' },
    control_mode: { jp: '操作方法', en: 'Controls' },
    distance: { jp: '距離', en: 'Distance' },
    position: { jp: '位置', en: 'Position' },
    counter_type: { jp: 'カウンター', en: 'Counter' },
    bo_state: { jp: 'BO/スタン', en: 'BO/Stun' },
    drive_req: { jp: '最小Dゲージ', en: 'Min D Gauge' },
    sa_req: { jp: '最小SAゲージ', en: 'Min SA Gauge' },
    vs_character: { jp: '対応キャラ', en: 'Opp Character' },
    special_condition: { jp: '特殊条件', en: 'Special Conditions' },
    damage_jp: { jp: 'ジャスパ後', en: 'After Just Parry' },
    damage_bo_guard: { jp: 'BOガード時', en: 'BO Block' },
    damage_normal: { jp: '通常', en: 'Normal' },
    damage_counter: { jp: 'C時', en: 'C' },
    damage_punish: { jp: 'PC時', en: 'PC' },
    damage_poison_normal: { jp: '通常(毒)', en: 'Normal (Poison)' },
    damage_poison_counter: { jp: 'C(毒)', en: 'C (Poison)' },
    damage_poison_punish: { jp: 'PC(毒)', en: 'PC (Poison)' },
    damage_normal_ca: { jp: '通常(CA)', en: 'Normal (CA)' },
    damage_counter_ca: { jp: 'C(CA)', en: 'C (CA)' },
    damage_punish_ca: { jp: 'PC(CA)', en: 'PC (CA)' },
    damage_poison_normal_ca: { jp: '通常(毒/CA)', en: 'Normal (Poison/CA)' },
    damage_poison_counter_ca: { jp: 'C(毒/CA)', en: 'C (Poison/CA)' },
    damage_poison_punish_ca: { jp: 'PC(毒/CA)', en: 'PC (Poison/CA)' },
    d_guard: { jp: 'Dゲージ削り/ガード時', en: 'D Gauge Chip/Block' },
    d_normal: { jp: 'Dゲージ削り/通常', en: 'D Gauge Chip/Normal' },
    d_pc: { jp: 'Dゲージ削り/PC', en: 'D Gauge Chip/PC' },
    drive_delta: { jp: 'Dゲージ増減/自分', en: 'D Gauge Delta/Self' },
    drive_delta_opponent: { jp: 'Dゲージ増減/相手', en: 'D Gauge Delta/Opp' },
    drive_efficiency: { jp: 'Dゲージ効率', en: 'D Gauge Efficiency' },
    sa_delta: { jp: 'SAゲージ増減/自分', en: 'SA Delta/Self' },
    sa_delta_opponent: { jp: 'SAゲージ増減/相手', en: 'SA Delta/Opp' },
    carry_distance: { jp: '運びヒット時', en: 'Carry on Hit' },
    end_distance: { jp: 'コンボ後距離ヒット時', en: 'End Distance on Hit' },
    frame_adv: { jp: 'フレーム差ヒット時', en: 'Frame Adv on Hit' },
    opponent_state: { jp: '相手状態', en: 'Opp State' },
    side_switch: { jp: '入替', en: 'Side Switch' },
    safe_jump: { jp: '詐欺飛び', en: 'Safe Jump' },
    interrupt: { jp: '割込', en: 'Interrupt' },
    oki: { jp: '重ね', en: 'Meaty' },
  };

  const XLSX_HEADER_KEYWORDS = {
    command: ['コンボ', '入力', 'コマンド', 'combo', 'command', 'input'],
    buttons: ['ボタン', 'button', 'buttons'],
    combo_notes: ['備考', 'メモ', 'コメント', 'notes', 'note', 'memo', 'comment'],
    control_mode: ['操作方法', 'm/c', 'control', 'mode'],
    position: ['状況', '位置', '画面端', '中央', '壁', 'position', 'corner', 'midscreen'],
    distance: ['距離', '間合', 'レンジ', 'distance', 'range'],
    special_condition: ['始動', 'スターター', '特殊条件', 'special', 'starter', 'condition'],
    damage_normal: ['ダメージ', 'damage', 'dmg'],
    frame_adv: ['有利', 'フレーム', 'frame', 'adv', 'advantage'],
    opponent_state: ['相手状態', '状態', 'opponent state', 'opp state', 'oppstate', 'state'],
    side_switch: ['表裏', '入替', 'sideswitch', 'side switch', 'cross'],
    frame_meter: ['フレームメーター', 'framemeter', 'frame meter'],
    game_version: ['ver', 'version', 'バージョン'],
  };

  const XLSX_DRIVE_KEYWORDS = ['dゲージ', 'ドライブ', 'drive'];
  const XLSX_SA_KEYWORDS = ['sa', 'super', 'スーパー'];
  const XLSX_REQ_KEYWORDS = ['使用', '消費', '必要', 'コスト', 'spent', 'cost', 'required', 'req'];
  const XLSX_DELTA_KEYWORDS = ['増減', '変化', 'delta', 'change', 'net', '+/-', '±', 'plusminus', '変動'];

  const SEARCH_FIELD_GROUPS = {
    command: ['command'],
    buttons: ['buttons'],
    notes: ['combo_notes'],
    conditions: [
      'control_mode',
      'distance',
      'position',
      'counter_type',
      'bo_state',
      'drive_req',
      'sa_req',
      'vs_character',
      'special_condition',
      'safe_jump',
      'interrupt',
      'oki',
      'game_version',
    ],
    damage: [
      'damage_jp',
      'damage_bo_guard',
      'damage_normal',
      'damage_counter',
      'damage_punish',
      'damage_poison_normal',
      'damage_poison_counter',
      'damage_poison_punish',
      'damage_normal_ca',
      'damage_counter_ca',
      'damage_punish_ca',
      'damage_poison_normal_ca',
      'damage_poison_counter_ca',
      'damage_poison_punish_ca',
    ],
    drive: ['d_guard', 'd_normal', 'd_pc'],
    other: ['carry_distance', 'end_distance', 'frame_adv', 'opponent_state', 'side_switch', 'game_version', 'frame_meter'],
  };

  const COLUMN_PRESETS = [
    { key: 'full', labelKey: 'presets.full', label: '全て', fields: null },
    {
      key: 'basic',
      labelKey: 'presets.basic',
      label: '基本',
      fields: [
        'distance',
        'position',
        'counter_type',
        'bo_state',
        'vs_character',
        'special_condition',
        'damage_normal',
        'damage_counter',
        'damage_punish',
        'd_guard',
        'd_normal',
        'drive_delta',
        'drive_efficiency',
        'sa_delta',
        'carry_distance',
        'frame_adv',
        'side_switch',
      ],
    },
    {
      key: 'simple',
      labelKey: 'presets.simple',
      label: '簡易',
      fields: [
        'counter_type',
        'bo_state',
        'special_condition',
        'damage_normal',
        'drive_delta',
        'drive_efficiency',
      ],
    },
    { key: 'custom', labelKey: 'presets.custom', label: 'カスタム', fields: null, custom: true },
  ];

  const ALWAYS_VISIBLE_FIELDS = new Set(['command', 'buttons', 'combo_notes', 'frame_meter']);
  const ALWAYS_HIDDEN_FIELDS = new Set();
  const COMBO_FIELD_WIDTHS = {
    control_mode: 78,
    distance: 65,
    position: 78,
    counter_type: 75,
    bo_state: 75,
    drive_req: 70,
    sa_req: 70,
    vs_character: 120,
    special_condition: 90,
    safe_jump: 140,
    interrupt: 65,
    oki: 70,
    drive_delta: 60,
    drive_delta_opponent: 60,
    drive_efficiency: 60,
    sa_delta: 60,
    sa_delta_opponent: 60,
    opponent_state: 96,
    side_switch: 78,
  };
  const AKI_POISON_VARIANT_FIELDS = [
    'damage_poison_normal',
    'damage_poison_counter',
    'damage_poison_punish',
    'damage_poison_normal_ca',
    'damage_poison_counter_ca',
    'damage_poison_punish_ca',
  ];
  const COMBO_HISTORY_LIMIT = 200;
  const UNDO_SKIP_REASONS_ON_HEAVY = new Set([
    'edit-field',
    'edit-command',
    'paste-command',
    'paste-grid',
  ]);
  const COMBO_CALC_INDEX_PATH = 'assets/data/combo_calc_index.json';
  const COUNTER_FIRST_HIT_DAMAGE_MULTIPLIER = 1.2;
  const PUNISH_FIRST_HIT_DAMAGE_MULTIPLIER = 1.2;
  const MODERN_SHORT_DAMAGE_MULTIPLIER = 0.8;
  const KIMBERLY_SA3_INSTALL_DAMAGE_MULTIPLIER = 1.11;
  const AKI_POISON_DOT_DAMAGE_PER_FRAME = 1;
  const AKI_POISON_DOT_POST_COMBO_STARTUP_FRAMES = 5;
  const AKI_POISON_BLOOM_COMBO_MULTIPLIER = 0.1;
  const AKI_POISON_BLOOM_PREPOISON_EXTRA_MULTIPLIER = 0.2625;
  const AKI_POISON_BLOOM_FIRST_HIT_PREPOISON_BONUS = 10;
  const VS_STAGE_WIDTH_UNITS = 560;
  const VS_CHARACTER_FRONT_WIDTH_MAP = Object.freeze({
    '-': 35,
    non_big: 35,
    big: 40,
    zangief: 43,
  });
  const STAGE_EDGE_X_ABS = 6.95;
  const EFFECTIVE_WALL_CONTACT_X_ABS = 7.65;
  const NEAR_WALL_X_ABS = 6.0;
  const NEAR_WALL_OPPONENT_START_FROM_WALL_VS = 200;
  const FAR_WALL_START_VS = 490;
  const DEFAULT_TIP_DISTANCE_DELTA_VS = 120;
  const CARRY_STAGE_CAP_VS = 1460;
  const POST_DISTANCE_SCREEN_CAP = 216;
  const CARRY_DISTANCE_WALL_TO_WALL_CAP = 460;
  const PD_PUSH_CAP_VS = 800;
  const PD_PUSH_OFFSET_VS = 245;
  const PD_PUSH_CORNER_VS = 280;
  const PD_PUSH_RANGE_VS = 520;
  const FRAME_METER_DRIVE_RUSH_PARRY_FRAMES = 3;
  const FRAME_METER_DRIVE_RUSH_EARLIEST_CANCEL_FALLBACK = 8;
  const FRAME_METER_DI_PC_FIRST_HIT_PROFILE = Object.freeze({
    startup: 25,
    active1: 1,
    invincibleGap: 1,
    active2: 2,
    invincibleRecovery: 62,
  });
  const FRAME_METER_AKI_SA1_HIT_PROFILE = Object.freeze({
    startup: 9,
    active1: 4,
    invincible1: 79,
    projectile1: 1,
    invincible2: 59,
    projectile2: 1,
    invincible3: 45,
  });
  const FRAME_METER_AKI_236_ANY_ANY_PROFILE = Object.freeze({
    normal: Object.freeze({
      startup: 20,
      active1: 1,
      invincible1: 12,
      active2: 1,
      invincible2: 25,
    }),
    bloom: Object.freeze({
      startup: 20,
      active1: 1,
      invincible1: 12,
      active2: 1,
      invincible2: 26,
      active3: 3,
      invincible3: 23,
    }),
  });
  const FRAME_METER_AKI_2MH_ANY_PROFILE = Object.freeze({
    startup: 29,
    active1: 15,
    recovery1: 30,
    active2: 0,
    recovery2: 0,
  });
  const FRAME_METER_FOLLOWUP_ACTIVE_WINDOW_BY_SOURCE_KEY = Object.freeze({});
  const AKI_POISON_MOVE_OVERRIDES = {
    '236L': {
      raw_recovery_frames: 24,
      raw_recovery_frames_counter: 26,
      raw_recovery_frames_punish: 78,
      flat_bonus: 12,
      post_combo_startup_frames: 13,
      single_step_punish_extra_bonus: 1,
    },
    '236LP': {
      raw_recovery_frames: 24,
      raw_recovery_frames_counter: 26,
      raw_recovery_frames_punish: 78,
      flat_bonus: 12,
      post_combo_startup_frames: 13,
      single_step_punish_extra_bonus: 1,
    },
    '236H': {
      flat_bonus: 14,
      skip_single_step_hit_type_bonus: true,
    },
    '236HP': {
      flat_bonus: 14,
      skip_single_step_hit_type_bonus: true,
    },
    '236M': {
      flat_bonus: 12,
      post_combo_startup_frames: 0,
      skip_single_step_hit_type_bonus: true,
    },
    '236MP': {
      flat_bonus: 12,
      post_combo_startup_frames: 0,
      skip_single_step_hit_type_bonus: true,
    },
    '214H': {
      raw_recovery_frames: 79,
      flat_bonus: 12,
      post_combo_poison_recovery_frames: 70,
      skip_single_step_hit_type_bonus: true,
    },
    '214HP': {
      raw_recovery_frames: 79,
      flat_bonus: 12,
      post_combo_poison_recovery_frames: 70,
      skip_single_step_hit_type_bonus: true,
    },
    '214MH': {
      raw_recovery_frames: 79,
      flat_bonus: 12,
      post_combo_poison_recovery_frames: 70,
      skip_single_step_hit_type_bonus: true,
    },
    '236236H': {
      post_combo_poison_recovery_frames: 95,
    },
    '236236HP': {
      post_combo_poison_recovery_frames: 95,
    },
    '236236P': {
      post_combo_poison_recovery_frames: 95,
    },
  };
  const AKI_BLOOM_FRAME_ADV_BY_SOURCE_KEY = Object.freeze({
    SPA_AKIDAKO_MODOKUGA: 84,
  });
  const CINEMATIC_SUPER_FRAME_ADV_BY_SOURCE_KEY = Object.freeze({
    SAA_03_START: 30,
    'SAA_03_START(1)': 30,
  });
  const AIR_HIT_FRAME_ADV_BY_SOURCE_KEY = Object.freeze({
    'SPA_KYOSYUTOTU(3)': 51,
  });
  const COMBO_CALC_INDEX_MIN_VERSION = 2;
  const COMBO_SCALING_STEP_PENALTY = 0.1;
  const COMBO_SCALING_DEFAULT_MIN = 0.08;
  const SA1_MIN_SCALING = 0.3;
  const SA2_MIN_SCALING = 0.4;
  const SA3_CA_MIN_SCALING = 0.5;
  const REMOVED_COMBO_FIELDS = [];
  // Auto-lock target fields (currently only derived D Gauge efficiency).
  const AUTO_LOCK_FIELD_KEYS = ['drive_efficiency'];
  // Auto-input write ownership tracking for derived fields.
  const AUTO_SOURCE_DERIVED_FIELDS = new Set([
    'damage_normal',
    'damage_counter',
    'damage_punish',
    'damage_jp',
    'damage_poison_normal',
    'damage_poison_counter',
    'damage_poison_punish',
    'damage_normal_ca',
    'damage_counter_ca',
    'damage_punish_ca',
    'damage_poison_normal_ca',
    'damage_poison_counter_ca',
    'damage_poison_punish_ca',
    'carry_distance',
    'end_distance',
    'frame_adv',
    'opponent_state',
    'side_switch',
    'safe_jump',
    'interrupt',
    'frame_meter',
    'drive_efficiency',
    'drive_delta',
    'd_guard',
    'd_normal',
    'd_pc',
    'drive_delta_opponent',
    'drive_req',
    'damage_bo_guard',
    'sa_delta',
    'sa_delta_opponent',
    'sa_req',
  ]);
  const NEGATIVE_CONVERT_FIELDS = new Set([
    'drive_delta',
    'drive_delta_opponent',
    'sa_delta',
    'sa_delta_opponent',
  ]);
  const ROW_CONTEXT_MENU_ITEMS = [
    { action: 'copy-rows', labelKey: 'context_copy_rows', group: 'clipboard' },
    { action: 'paste-rows', labelKey: 'context_paste_rows', group: 'clipboard' },
    { action: 'insert-copied-below', labelKey: 'context_insert_copied_below', group: 'clipboard' },
    { action: 'insert-rows', labelKey: 'context_insert_rows', group: 'edit' },
    { action: 'delete-rows', labelKey: 'context_delete_rows', group: 'edit' },
    { action: 'clear-rows', labelKey: 'context_clear_rows', group: 'edit' },
    { action: 'frame-meter-details', labelKey: 'context_frame_meter_details', group: 'view' },
    { action: 'open-in-tree', labelKey: 'context_open_in_tree', group: 'view' },
    { action: 'add-to-compare', labelKey: 'context_add_to_compare', group: 'compare' },
    { action: 'toggle-combo-trial', labelKey: 'context_add_to_trial', group: 'training' },
  ];
  const HEADER_CONTEXT_MENU_ITEMS = [
    { action: 'sort-asc', labelKey: 'context_sort_asc' },
    { action: 'sort-desc', labelKey: 'context_sort_desc' },
    { action: 'show-column', labelKey: 'context_header_show' },
    { action: 'hide-column', labelKey: 'context_header_hide' },
    { action: 'clear-values', labelKey: 'context_clear_values' },
    { action: 'to-negative', labelKey: 'context_convert_negative' },
    { action: 'open-numeric-filter', labelKey: 'context_filter_numeric' },
    { action: 'clear-filter', labelKey: 'context_clear_filter' },
  ];
  let comboIdSeed = 0;
  let rowContextMenuBound = false;
  let headerContextMenuBound = false;
  let comboGlobalShortcutsBound = false;
  let comboGridPasteBound = false;
  let comboCalcIndexData = null;
  let comboCalcIndexPromise = null;
  const comboScaleRuleCache = new Map();

  const SEARCH_CATEGORY_FIELDS = {
    combo: ['combo_notes'],
    command: ['command'],
    buttons: ['buttons'],
    notes: ['combo_notes'],
    conditions: SEARCH_FIELD_GROUPS.conditions,
    damage: SEARCH_FIELD_GROUPS.damage,
    drive: SEARCH_FIELD_GROUPS.drive,
    other: SEARCH_FIELD_GROUPS.other,
  };

  const state = {
    groups: [],
    combos: [],
    viewIndexes: [],
    renderLimit: 0,
    hydrationPromise: null,
    hydrationQueued: false,
    hydrationSession: 0,
    warningSweepQueued: false,
    hydrationLoading: false,
    importLoading: false,
    pendingPostImportVisualHydration: false,
    currentCharacter: '',
    activeCell: null,
    controlMode: 'classic',
    syncing: false,
    hiddenColumns: new Set(),
    customHiddenColumns: new Set(),
    columnPreset: 'basic',
    baseColumnEntries: null,
    sort: {
      field: null,
      direction: 1,
    },
    filters: {
      search: '',
      fieldQuery: '',
      fieldFields: [],
      headerField: '',
      headerQuery: '',
      headerValues: [],
      headerNumeric: {
        field: '',
        op: '',
        v1: '',
        v2: '',
      },
      command_scope: [],
      mode: [],
      position: [],
      distance: [],
      counter: [],
      bo: [],
      vs: [],
      interrupt: [],
      special: [],
      version: [],
      safe_jump: [],
      sa: [],
      ranges: {},
      control: 'all',
    },
    keymaps: null,
    keymapNoticeTimer: null,
    activeDevice: 'keyboard',
    rowVisibility: {
      frame: false,
      buttons: true,
      notes: true,
    },
    autoInputEnabled: true,
    autoInputOverwriteManual: false,
    uiLayout: 'legacy',
    selectedRows: new Set(),
    rowSelectAnchor: -1,
    selectedColumns: new Set(),
    colSelectAnchor: -1,
    notationDisplayStyle: 'default',
    isDirty: false,
    autosaveTimer: null,
    autosaveIdleId: null,
    autosaveDeferredId: null,
    autosaveToken: 0,
    autosaveQuotaBlocked: false,
    lastSavedAt: 0,
    draftSavedAt: 0,
    lastShortBackupAt: 0,
    lastLongBackupAt: 0,
    importBackupAt: 0,
    lastSaveError: '',
    recoverySource: '',
    customShortcuts: [],
    searchDebounceTimer: null,
    notationUnknownTerms: new Set(),
    notationImportPreview: {
      total: 0,
      rows: [],
      importedAt: 0,
    },
    notationUnknownRules: {},
    notationManagerRows: [],
    xlsxMapPresets: null,
    xlsxMapModalContext: null,
    rowContextMenu: {
      open: false,
      comboId: '',
      rowIndex: -1,
      rowEl: null,
      returnFocusEl: null,
    },
    frameMeterModal: {
      open: false,
      rowIndex: -1,
      returnFocusEl: null,
      forceStandalone: false,
      renderAsTreeDocked: false,
      restoreTreeDockedOnClose: false,
      treeDockedRowIndex: -1,
    },
    headerContextMenu: {
      open: false,
      field: '',
      filterField: '',
      label: '',
      columns: [],
      filterOptions: [],
      selectedValues: [],
      searchText: '',
      numericEnabled: false,
      numericOp: 'eq',
      numericV1: '',
      numericV2: '',
      headerEl: null,
      tableEl: null,
      returnFocusEl: null,
    },
    comboClipboard: null,
    compareComboIds: [],
    treeViewPlacedRowCount: 0,
    historyApplying: false,
    undoStack: [],
    redoStack: [],
    gamepad: {
      raf: null,
      lastButtons: {},
      lastDir: '',
    },
    loadingMore: false,
    autoLoadMorePaused: false,
    autoLoadMorePauseScrollTop: null,
    pendingBottomJumpIndex: -1,
    suppressBottomJumpCancel: false,
    virtual: {
      enabled: true,
      poolSize: 0,
      windowStart: 0,
      viewCount: 0,
      avgHeight: 72,
      rowHeights: [],
      prefixSums: [],
      viewIndexByCombo: new Map(),
      needsPrefixRebuild: false,
      topSpacer: null,
      bottomSpacer: null,
      scrollBound: false,
      lastScrollTop: 0,
      scrollRaf: null,
      lastViewCount: 0,
    },
  };

  const ui = {};
  const vendorScriptPromises = {};
  let dirtyStateGuardsBound = false;
  let frameVersionEventsBound = false;
  const PERF_ENABLED = (() => {
    try {
      const params = new URLSearchParams(window.location.search || '');
      if (params.get('perf') === '1') return true;
      return localStorage.getItem('lm_perf') === '1';
    } catch {
      return false;
    }
  })();
  const FRAME_METER_DISABLED = (() => {
    try {
      const params = new URLSearchParams(window.location.search || '');
      if (params.get('nofm') === '1') return true;
      if (params.get('noframe') === '1') return true;
      if (params.get('frame_meter') === '0') return true;
      return localStorage.getItem('lm_disable_fm') === '1';
    } catch {
      return false;
    }
  })();

  const qs = (id) => document.getElementById(id);

  function isVirtualScrollEnabled() {
    return !!(VIRTUAL_SCROLL_ENABLED && state && state.virtual && state.virtual.enabled);
  }

  function getComboCount() {
    return Array.isArray(state.combos) ? state.combos.length : 0;
  }

  function getPerfRowCount() {
    return isVirtualScrollEnabled() ? getComboCount() : (state.groups ? state.groups.length : 0);
  }

  function createPerfLogger(scope) {
    if (!PERF_ENABLED || typeof performance === 'undefined') return () => { };
    const start = performance.now();
    let last = start;
    return (label) => {
      const now = performance.now();
      const delta = (now - last).toFixed(1);
      const total = (now - start).toFixed(1);
      // eslint-disable-next-line no-console
      console.info(`[LM PERF:${scope}] ${label} +${delta}ms (total ${total}ms)`);
      last = now;
    };
  }

  // Render full dataset so search/filter always apply to all combos.
  const GROUP_BUILD_CHUNK = 32;
  const TABLE_APPLY_CHUNK = 64;
  const CHUNKED_APPLY_THRESHOLD = 180;
  const WARNING_SWEEP_THRESHOLD = 320;
  const WARNING_SWEEP_CHUNK = 24;
  const WARNING_SWEEP_BUDGET_MS = 4;
  const WARNING_SWEEP_MAX_PER_TICK = 48;
  const WARNING_SWEEP_HARD_CAP_ROWS = 220;
  const FAST_BOOT_THRESHOLD = 320;
  const FAST_BOOT_ROWS = 36;
  const BACKGROUND_HYDRATE_STEP = 64;
  const BACKGROUND_GROUP_BUILD_CHUNK = 16;
  const BACKGROUND_APPLY_CHUNK = 12;
  const LOAD_MORE_CHUNK = 36;
  const AUTO_BACKGROUND_LOAD_MORE = true;
  // Performance tuning baseline (validated on large combo datasets):
  // - Keep auto-load incremental near viewport bottom (never hydrate full on scroll).
  // - Keep frame-meter queue budget small and visible hydration enqueue-only.
  // - Keep per-tick visible hydration low to avoid long main-thread stalls.
  const STICKY_BODY_DISABLE_THRESHOLD = 120;
  const DERIVED_AUTO_REFRESH_MAX_LOADED_ROWS = 220;
  /** When false, combo table frame-meter cells stay empty; full meter is built only in Combo Details (#frameMeterModalVisual). */
  const FRAME_METER_RENDER_IN_TABLE_ROWS = false;
  // If table rendering is enabled: when true, only the active row gets a live strip (saves DOM when many rows load).
  const FRAME_METER_ACTIVE_ROW_ONLY = false;
  const FRAME_METER_QUEUE_BUDGET_MS = 4;
  const FRAME_METER_QUEUE_MAX_PER_TICK = 4;
  const FRAME_METER_QUEUE_MAX_SCAN_PER_TICK = 20;
  const FRAME_METER_LITE_MODE_ROW_THRESHOLD = 999999;
  const VIRTUAL_SCROLL_ENABLED = false;
  const USE_CLONED_COMBO_HEADER = false;
  const VIRTUAL_OVERSCAN = 6;
  const VIRTUAL_MIN_POOL = 12;
  const VIRTUAL_MAX_POOL = 200;
  /** Tag / frame-meter band row height (drives --combo-tag-row-height + inline lock). */
  const COMBO_TAG_ROW_HEIGHT_PX = 26;
  const COMBO_TAG_ROW_INNER_MIN_PX = 22;

  function shouldUseFrameMeterLiteMode() {
    const loadedRows = Math.max(0, Number(state && state.groups ? state.groups.length : 0) || 0);
    return loadedRows >= FRAME_METER_LITE_MODE_ROW_THRESHOLD;
  }

  function yieldToBrowser() {
    return new Promise((resolve) => {
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => resolve());
        return;
      }
      window.setTimeout(resolve, 0);
    });
  }

  function resetRenderLimitForCurrentData(options = {}) {
    const total = Array.isArray(state.combos) ? state.combos.length : 0;
    if (!total) {
      state.renderLimit = 0;
      return;
    }
    if (isVirtualScrollEnabled()) {
      state.renderLimit = total;
      return;
    }
    const baseline = getFastBootTarget(total);
    const keepCurrent = !(options && options.keepCurrent === false);
    if (!keepCurrent) {
      state.renderLimit = baseline;
      return;
    }
    const current = Math.max(0, Number(state.renderLimit) || 0);
    state.renderLimit = Math.min(total, Math.max(current, baseline));
  }

  function getRenderTargetCount() {
    const total = Array.isArray(state.combos) ? state.combos.length : 0;
    if (!total) return 0;
    if (isVirtualScrollEnabled()) return total;
    const limit = Math.max(0, Number(state.renderLimit) || 0);
    if (!limit) return Math.min(total, getFastBootTarget(total));
    return Math.min(total, limit);
  }

  function getFastBootTarget(total) {
    const count = Math.max(0, Number(total) || 0);
    if (count <= FAST_BOOT_THRESHOLD) return count;
    return Math.min(FAST_BOOT_ROWS, count);
  }

  function getViewIndexes() {
    if (!Array.isArray(state.viewIndexes) || !state.viewIndexes.length) {
      return Array.from({ length: getComboCount() }, (_, i) => i);
    }
    return state.viewIndexes;
  }

  function getViewIndexForCombo(comboIndex) {
    if (!isVirtualScrollEnabled()) return comboIndex;
    const map = state.virtual && state.virtual.viewIndexByCombo ? state.virtual.viewIndexByCombo : null;
    if (map && map.has(comboIndex)) return map.get(comboIndex);
    return -1;
  }

  function getComboIndexForView(viewIndex) {
    const view = getViewIndexes();
    if (!Number.isFinite(viewIndex) || viewIndex < 0 || viewIndex >= view.length) return -1;
    return Number(view[viewIndex]);
  }

  function getVisibleGroupForCombo(comboIndex) {
    if (!Number.isFinite(comboIndex) || comboIndex < 0) return null;
    return state.groups.find((group) => Number(group && group.index) === comboIndex) || null;
  }

  function resetHydrationState() {
    state.hydrationSession = (Number(state.hydrationSession) || 0) + 1;
    state.hydrationPromise = null;
    state.hydrationQueued = false;
    state.warningSweepQueued = false;
    clearFrameMeterRowHtmlCache();
    updateHydrationStatusUi(false);
  }

  function createComboId() {
    comboIdSeed += 1;
    return `cmb_${Date.now().toString(36)}_${comboIdSeed.toString(36)}`;
  }

  function normalizeComboAutoLocks(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const out = {};
    AUTO_LOCK_FIELD_KEYS.forEach((field) => {
      out[field] = source[field] === true;
    });
    return out;
  }

  function normalizeComboAutoSource(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const out = {};
    AUTO_SOURCE_DERIVED_FIELDS.forEach((field) => {
      const value = String(source[field] || '').trim().toLowerCase();
      if (value === 'user' || value === 'auto') out[field] = value;
    });
    return out;
  }

  function ensureComboAutoSource(combo) {
    if (!combo || typeof combo !== 'object') return {};
    combo._autoSource = normalizeComboAutoSource(combo._autoSource);
    return combo._autoSource;
  }

  function getComboFieldSource(combo, field) {
    if (!combo || typeof combo !== 'object') return '';
    const key = String(field || '').trim();
    if (!key || !AUTO_SOURCE_DERIVED_FIELDS.has(key)) return '';
    const source = ensureComboAutoSource(combo);
    const value = String(source[key] || '').trim().toLowerCase();
    if (value === 'user' || value === 'auto') return value;
    // Legacy/imported rows may have manual derived values with no ownership tag yet.
    const legacyValue = String(combo[key] == null ? '' : combo[key]).trim();
    if (!legacyValue) return '';
    source[key] = 'user';
    return 'user';
  }

  function setComboFieldSource(combo, field, sourceType) {
    if (!combo || typeof combo !== 'object') return;
    const key = String(field || '').trim();
    if (!key || !AUTO_SOURCE_DERIVED_FIELDS.has(key)) return;
    const normalizedSource = String(sourceType || '').trim().toLowerCase();
    const source = ensureComboAutoSource(combo);
    if (normalizedSource === 'user' || normalizedSource === 'auto') {
      source[key] = normalizedSource;
      return;
    }
    if (Object.prototype.hasOwnProperty.call(source, key)) delete source[key];
  }

  function canAutoOverwriteComboField(combo, field) {
    const source = getComboFieldSource(combo, field);
    if (state.autoInputOverwriteManual === true) return true;
    if (isComboFieldLocked(combo, field)) return false;
    return source !== 'user';
  }

  function ensureComboIdentity(combo) {
    if (!combo || typeof combo !== 'object') return '';
    if (!String(combo._id || '').trim()) {
      combo._id = createComboId();
    }
    combo._autoLocks = normalizeComboAutoLocks(combo._autoLocks);
    combo._autoSource = normalizeComboAutoSource(combo._autoSource);
    return combo._id;
  }

  function getComboIndexById(comboId) {
    const target = String(comboId || '').trim();
    if (!target) return -1;
    for (let i = 0; i < state.combos.length; i += 1) {
      const combo = state.combos[i];
      if (!combo) continue;
      if (String(combo._id || '') === target) return i;
    }
    return -1;
  }

  function normalizeStoredCompareComboIds() {
    if (!Array.isArray(state.compareComboIds)) state.compareComboIds = [];
    state.compareComboIds = state.compareComboIds
      .map((id) => String(id || '').trim())
      .filter(Boolean)
      .filter((id, i, arr) => arr.indexOf(id) === i)
      .slice(0, COMBO_COMPARE_MAX);
    const valid = [];
    state.compareComboIds.forEach((id) => {
      if (getComboIndexById(id) >= 0) valid.push(id);
    });
    if (valid.length !== state.compareComboIds.length) {
      state.compareComboIds = valid;
      saveUiPrefs();
    }
  }

  function refreshCompareTrayUi() {
    const lang = getComboLang();
    const dock = qs('comboCompareDock');
    const label = qs('comboCompareTrayLabel');
    const openBtn = qs('comboCompareOpenBtn');
    const clearBtn = qs('comboCompareClearBtn');
    const n = Array.isArray(state.compareComboIds) ? state.compareComboIds.length : 0;
    const hideCompareDockForView = document.body && document.body.getAttribute('data-view') === 'frame';
    if (dock) {
      if (n > 0 && !hideCompareDockForView) {
        dock.removeAttribute('hidden');
        dock.setAttribute('aria-hidden', 'false');
      } else {
        dock.setAttribute('hidden', '');
        dock.setAttribute('aria-hidden', 'true');
      }
    }
    const tmpl = comboT('ui.compare_tray_label', lang) || 'Compare ({n}/{max})';
    if (label) {
      label.textContent = tmpl.replace('{n}', String(n)).replace('{max}', String(COMBO_COMPARE_MAX));
    }
    if (openBtn) {
      openBtn.disabled = n < 2;
      openBtn.textContent = comboT('ui.compare_open', lang) || 'Compare';
    }
    if (clearBtn) {
      clearBtn.disabled = n < 1;
      clearBtn.textContent = comboT('ui.compare_clear', lang) || 'Clear';
    }
  }

  function addComboIndexesToCompare(indexes) {
    const lang = getComboLang();
    normalizeStoredCompareComboIds();
    const existing = new Set(state.compareComboIds);
    let added = 0;
    const rows = Array.isArray(indexes) ? indexes : [];
    rows.forEach((idx) => {
      const row = Number(idx);
      if (!Number.isFinite(row) || row < 0 || row >= state.combos.length) return;
      if (state.compareComboIds.length >= COMBO_COMPARE_MAX) return;
      const combo = state.combos[row];
      if (!combo) return;
      const id = ensureComboIdentity(combo);
      if (existing.has(id)) return;
      state.compareComboIds.push(id);
      existing.add(id);
      added += 1;
    });
    if (added) saveUiPrefs();
    refreshCompareTrayUi();
    if (added) {
      showExportToast(comboMsg('compare_added', { count: added }, lang), false, { dim: true });
    } else if (rows.length && state.compareComboIds.length >= COMBO_COMPARE_MAX) {
      showExportToast(comboMsg('compare_full', null, lang), true, { dim: true });
    }
  }

  function removeCompareComboId(comboId) {
    const id = String(comboId || '').trim();
    if (!id) return;
    const next = state.compareComboIds.filter((x) => String(x) !== id);
    if (next.length === state.compareComboIds.length) return;
    state.compareComboIds = next;
    saveUiPrefs();
    refreshCompareTrayUi();
    const overlay = qs('comboCompareOverlay');
    if (overlay && !overlay.classList.contains('hidden')) {
      renderComboCompareModalTable();
      const host = qs('comboCompareTableHost');
      if (!host || !host.querySelector('.combo-compare-layout-table')) {
        closeComboCompareModal();
      }
    }
  }

  function clearCompareComboList() {
    if (!state.compareComboIds.length) return;
    state.compareComboIds = [];
    saveUiPrefs();
    refreshCompareTrayUi();
    const overlay = qs('comboCompareOverlay');
    if (overlay && !overlay.classList.contains('hidden')) {
      closeComboCompareModal();
    }
  }

  function computeCompareRankMapAmongIndices(field, comboIndices) {
    if (!NUMERIC_FIELDS.has(field)) return null;
    const rows = Array.isArray(comboIndices) ? comboIndices : [];
    const items = [];
    rows.forEach((comboIdx) => {
      const idx = Number(comboIdx);
      if (!Number.isFinite(idx) || idx < 0) return;
      const combo = state.combos[idx];
      if (combo) items.push({ idx, combo });
    });
    if (!items.length) return new Map();
    const higherBetter = !COMPARE_RANK_LOWER_IS_BETTER.has(field);
    items.sort((a, b) => {
      const c = compareComboField(a.combo, b.combo, field);
      return higherBetter ? -c : c;
    });
    const rankMap = new Map();
    let i = 0;
    while (i < items.length) {
      let j = i + 1;
      while (j < items.length && compareComboField(items[i].combo, items[j].combo, field) === 0) {
        j += 1;
      }
      const rank = i + 1;
      const total = items.length;
      for (let k = i; k < j; k += 1) {
        rankMap.set(items[k].idx, { rank, total });
      }
      i = j;
    }
    return rankMap;
  }

  function getCompareTableFieldLabel(field, lang) {
    const active = lang || getComboLang();
    if (field === 'command') return active === 'en' ? 'Command' : 'コマンド';
    if (field === 'buttons') return active === 'en' ? 'Buttons' : 'ボタン';
    if (field === 'tags') return active === 'en' ? 'Tags' : 'タグ';
    if (field === 'combo_notes') return active === 'en' ? 'Notes' : 'メモ';
    if (field === 'game_version') return active === 'en' ? 'Game Version' : 'ゲームVer';
    const entry = XLSX_FIELD_LABELS[field];
    if (entry) return String((active === 'en' ? entry.en : entry.jp) || entry.en || field);
    return field;
  }

  function buildCompareModalSectionPlan(lang) {
    const h = (filterKey, en, jp) => comboT(`filter.${filterKey}`, lang) || (lang === 'en' ? en : jp);
    const allowed = new Set(COMBO_COMPARE_TABLE_FIELDS);
    const sections = [
      { fields: ['command', 'buttons', 'combo_notes', 'tags'] },
      { title: h('range_group_conditions', 'Conditions', '条件'), fields: ['control_mode', 'distance', 'position', 'counter_type', 'bo_state', 'drive_req', 'sa_req', 'vs_character', 'special_condition'] },
      { title: h('range_group_damage', 'Damage', 'ダメージ'), fields: ['damage_jp', 'damage_bo_guard', 'damage_normal', 'damage_counter', 'damage_punish'] },
      { title: h('range_group_damage_ca', 'CA Damage', 'CAダメージ'), fields: ['damage_normal_ca', 'damage_counter_ca', 'damage_punish_ca'] },
      { title: h('range_group_damage_poison', 'Damage (Poison)', 'ダメージ(毒)'), fields: ['damage_poison_normal', 'damage_poison_counter', 'damage_poison_punish'] },
      { title: h('range_group_damage_poison_ca', 'Damage (Poison/CA)', 'ダメージ(毒/CA)'), fields: ['damage_poison_normal_ca', 'damage_poison_counter_ca', 'damage_poison_punish_ca'] },
      { title: h('range_group_d_gauge', 'D Gauge', 'Dゲージ'), fields: ['d_guard', 'd_normal', 'd_pc', 'drive_delta', 'drive_delta_opponent', 'drive_efficiency'] },
      { title: h('range_group_sa_gauge', 'SA Gauge', 'SAゲージ'), fields: ['sa_delta', 'sa_delta_opponent'] },
      { title: h('range_group_other', 'Other', 'その他'), fields: ['carry_distance', 'end_distance', 'frame_adv', 'opponent_state', 'safe_jump', 'side_switch', 'interrupt', 'oki', 'game_version'] },
    ];
    return sections
      .map((sec) => ({
        title: sec.title,
        fields: sec.fields.filter((f) => allowed.has(f)),
      }))
      .filter((sec) => sec.fields.length);
  }

  function formatCompareLayoutFieldValue(field, combo, lang) {
    const active = lang || getComboLang();
    if (field === 'control_mode') {
      const c = canonicalControlMode(String(combo && combo.control_mode != null ? combo.control_mode : ''));
      if (!c) return '-';
      if (c === '両方') return comboValueLabel('both', '両方', active);
      if (c === 'classic') return comboValueLabel('classic', 'Classic', active);
      if (c === 'modern') return comboValueLabel('modern', 'Modern', active);
      return String(combo.control_mode || '').trim() || '-';
    }
    return null;
  }

  function formatCompareTableCell(field, combo, lang) {
    const active = lang || getComboLang();
    if (field === 'command') return formatCommandForDisplay(String(combo.command || ''), active) || '-';
    if (field === 'buttons') return String(combo.buttons || combo.command || '').trim() || '-';
    if (field === 'combo_notes') return String(combo.combo_notes || '').trim() || '-';
    if (field === 'tags') return String(combo.tags || '').trim() || '-';
    if (field === 'game_version') return String(combo.game_version || '').trim() || '-';
    const layout = formatCompareLayoutFieldValue(field, combo, active);
    if (layout != null) return layout;
    return formatMaybeNumberText(combo[field]);
  }

  function compareModalCellDisplayHtml(field, combo, lang) {
    const active = lang || getComboLang();
    if (field === 'command') {
      const t = formatCommandForDisplay(String(combo.command || ''), active) || '-';
      return escapeHtml(t);
    }
    if (field === 'buttons') {
      const raw = String(combo.buttons || '').trim() || String(combo.command || '').trim();
      if (!raw) return escapeHtml('-');
      const canonical = canonicalizeCommandForStorage(raw);
      const html = renderNotationIconsOnlyFromCanonical(canonical, active);
      if (html) return html;
      return escapeHtml(formatCommandForDisplay(canonical, active) || '-');
    }
    if (field === 'tags') {
      const raw = String(combo.tags || '').trim();
      const html = renderTagChipsHtml(raw, active);
      return html || escapeHtml('-');
    }
    return escapeHtml(formatCompareTableCell(field, combo, lang));
  }

  function compareModalValueCellClass(field) {
    if (field === 'buttons' || field === 'tags') return 'combo-compare-readonly-val combo-compare-readonly-val--rich';
    const base = 'combo-compare-readonly-val';
    if (NUMERIC_FIELDS.has(field)) return `${base} combo-compare-readonly-val--numeric`;
    return base;
  }

  function syncCompareOverlayCommandFontSize() {
    const overlay = qs('comboCompareOverlay');
    const comboView = qs('comboView');
    if (!overlay) return;
    if (comboView) {
      const raw = getComputedStyle(comboView).getPropertyValue('--command-font-size').trim();
      if (raw) {
        overlay.style.setProperty('--command-font-size', raw);
        return;
      }
    }
    overlay.style.removeProperty('--command-font-size');
  }

  function renderComboCompareModalTable() {
    const host = qs('comboCompareTableHost');
    if (!host) return;
    syncCompareOverlayCommandFontSize();
    const lang = getComboLang();
    normalizeStoredCompareComboIds();
    const ids = state.compareComboIds.slice(0, COMBO_COMPARE_MAX);
    const indices = ids.map((id) => getComboIndexById(id)).filter((i) => i >= 0);
    if (indices.length < 2) {
      host.innerHTML = '';
      return;
    }
    const colspan = 1 + indices.length;
    const rankMaps = new Map();
    COMBO_COMPARE_TABLE_FIELDS.forEach((field) => {
      if (NUMERIC_FIELDS.has(field)) {
        rankMaps.set(field, computeCompareRankMapAmongIndices(field, indices));
      }
    });
    const esc = (s) => escapeHtml(String(s == null ? '' : s));
    const removeTitle = esc(comboT('ui.compare_col_remove', lang) || comboT('ui.compare_close', lang) || 'Remove');
    const colgroup = `<colgroup><col class="combo-compare-col-rowhead" />${indices.map(() => '<col class="combo-compare-col-combo" />').join('')}</colgroup>`;
    let body = '';
    let compareFieldRowIndex = 0;
    const sections = buildCompareModalSectionPlan(lang);
    sections.forEach((sec) => {
      if (sec.title) {
        body += `<tr class="combo-details-layout-section split combo-compare-section"><th colspan="${colspan}">${esc(sec.title)}</th></tr>`;
      }
      sec.fields.forEach((field) => {
        const label = esc(getCompareTableFieldLabel(field, lang));
        const rm = rankMaps.get(field);
        const parityClass = compareFieldRowIndex % 2 === 0
          ? 'combo-compare-field-row--even'
          : 'combo-compare-field-row--odd';
        compareFieldRowIndex += 1;
        body += `<tr class="combo-compare-field-row ${parityClass}">
          <th class="combo-details-layout-cell combo-compare-field-label" scope="row">
            <div class="combo-details-layout-cell-inner">
              <span class="combo-details-layout-label">${label}</span>
            </div>
          </th>`;
        indices.forEach((idx) => {
          const combo = state.combos[idx];
          const display = compareModalCellDisplayHtml(field, combo, lang);
          const valClass = compareModalValueCellClass(field);
          const rk = rm ? rm.get(idx) : null;
          const rankLine = rk
            ? `<span class="combo-details-layout-label combo-compare-rank-line">#${rk.rank} / ${rk.total}</span>`
            : '<span class="combo-details-layout-label combo-compare-rank-line combo-compare-rank-line--empty">&nbsp;</span>';
          const id = esc(String(combo._id || ''));
          const removeBtn = field === 'command'
            ? `<button type="button" class="combo-compare-remove" data-compare-remove="${id}" title="${removeTitle}">×</button>`
            : '';
          const innerCls = field === 'command'
            ? 'combo-details-layout-cell-inner combo-compare-value-inner--has-remove'
            : 'combo-details-layout-cell-inner';
          const tdCls = field === 'command'
            ? 'combo-details-layout-cell combo-compare-value-cell combo-compare-value-cell--has-remove'
            : 'combo-details-layout-cell combo-compare-value-cell';
          body += `<td class="${tdCls}">
            <div class="${innerCls}">
              ${removeBtn}
              ${rankLine}
              <div class="${valClass}">${display}</div>
            </div>
          </td>`;
        });
        body += '</tr>';
      });
    });
    host.innerHTML = `<table class="combo-details-layout-table combo-range-layout-table combo-compare-layout-table" role="grid">${colgroup}${body}</table>`;
  }

  function refreshComboCompareModalChrome() {
    const lang = getComboLang();
    const title = qs('comboCompareTitle');
    const closeBtn = qs('comboCompareCloseBtn');
    if (title) title.textContent = comboT('ui.compare_title', lang) || 'Compare';
    if (closeBtn) {
      closeBtn.setAttribute('aria-label', comboT('ui.compare_close', lang) || 'Close');
    }
  }

  function openComboCompareModal() {
    const lang = getComboLang();
    normalizeStoredCompareComboIds();
    const ids = state.compareComboIds.filter((id) => getComboIndexById(id) >= 0);
    if (ids.length < 2) {
      showExportToast(comboMsg('compare_need_two', null, lang), true, { dim: true });
      return;
    }
    const overlay = qs('comboCompareOverlay');
    if (!overlay) return;
    refreshComboCompareModalChrome();
    renderComboCompareModalTable();
    overlay.classList.remove('hidden');
    overlay.setAttribute('aria-hidden', 'false');
    const closeBtn = qs('comboCompareCloseBtn');
    if (closeBtn && typeof closeBtn.focus === 'function') closeBtn.focus({ preventScroll: true });
  }

  function closeComboCompareModal() {
    const overlay = qs('comboCompareOverlay');
    if (!overlay) return;
    overlay.classList.add('hidden');
    overlay.setAttribute('aria-hidden', 'true');
  }

  let comboCompareUiBound = false;
  function initComboCompareUi() {
    if (comboCompareUiBound) return;
    comboCompareUiBound = true;
    normalizeStoredCompareComboIds();
    refreshCompareTrayUi();
    const openBtn = qs('comboCompareOpenBtn');
    const clearBtn = qs('comboCompareClearBtn');
    const overlay = qs('comboCompareOverlay');
    const closeBtn = qs('comboCompareCloseBtn');
    const host = qs('comboCompareTableHost');
    if (openBtn) {
      openBtn.addEventListener('click', () => openComboCompareModal());
    }
    if (clearBtn) {
      clearBtn.addEventListener('click', () => clearCompareComboList());
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', () => closeComboCompareModal());
    }
    if (overlay) {
      overlay.addEventListener('click', (ev) => {
        if (ev.target.closest('.combo-compare-panel')) return;
        closeComboCompareModal();
      });
    }
    if (host) {
      host.addEventListener('click', (ev) => {
        const btn = ev.target && ev.target.closest ? ev.target.closest('[data-compare-remove]') : null;
        if (!btn) return;
        ev.preventDefault();
        removeCompareComboId(btn.getAttribute('data-compare-remove') || '');
      });
    }
    document.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape') return;
      const o = qs('comboCompareOverlay');
      if (!o || o.classList.contains('hidden')) return;
      ev.preventDefault();
      closeComboCompareModal();
    });
  }

  function getGroupIndexFromRow(row) {
    if (!row) return -1;
    const fromDataset = Number(row.dataset && row.dataset.row != null ? row.dataset.row : NaN);
    if (Number.isFinite(fromDataset) && fromDataset >= 0) return fromDataset;
    return state.groups.findIndex((group) => group && Array.isArray(group.rowList) && group.rowList.includes(row));
  }

  function queueCommandWarningSweep() {
    if (state.warningSweepQueued) return;
    state.warningSweepQueued = true;
    const session = state.hydrationSession;
    let cursor = 0;
    const hardCap = Math.max(1, Math.min(
      Number(WARNING_SWEEP_HARD_CAP_ROWS) || WARNING_SWEEP_HARD_CAP_ROWS,
      state.groups.length,
    ));
    const runTick = () => {
      if (session !== state.hydrationSession) {
        state.warningSweepQueued = false;
        return;
      }
      const total = state.groups.length;
      if (!total) {
        state.warningSweepQueued = false;
        return;
      }
      const tickStart = (typeof performance !== 'undefined' && performance.now)
        ? performance.now()
        : Date.now();
      let processed = 0;
      while (cursor < total && cursor < hardCap) {
        const group = state.groups[cursor];
        cursor += 1;
        if (group) refreshCommandWarning(group.index);
        processed += 1;
        const now = (typeof performance !== 'undefined' && performance.now)
          ? performance.now()
          : Date.now();
        if (
          processed >= WARNING_SWEEP_MAX_PER_TICK
          || processed >= WARNING_SWEEP_CHUNK
          || (now - tickStart) >= WARNING_SWEEP_BUDGET_MS
        ) {
          break;
        }
      }
      if (cursor < total && cursor < hardCap) {
        window.setTimeout(runTick, 0);
        return;
      }
      state.warningSweepQueued = false;
    };
    window.setTimeout(runTick, 0);
  }

  async function hydrateGroupsToTarget(targetCount, options = {}) {
    const count = Math.max(0, Number(targetCount) || 0);
    if (!count || state.groups.length >= count) {
      updateHydrationStatusUi(false);
      return;
    }
    updateHydrationStatusUi(true);
    if (state.hydrationPromise) {
      await state.hydrationPromise;
      if (state.groups.length >= count) return;
    }
    const session = state.hydrationSession;
    const stepSize = Math.max(1, Number(options.stepSize) || BACKGROUND_HYDRATE_STEP);
    const rowBuildChunkSize = Math.max(1, Number(options.rowBuildChunkSize) || GROUP_BUILD_CHUNK);
    const applyChunkSize = Math.max(1, Number(options.applyChunkSize) || TABLE_APPLY_CHUNK);
    const applyOptions = options && options.applyOptions && typeof options.applyOptions === 'object'
      ? options.applyOptions
      : null;
    const lowPriority = options && options.lowPriority === true;
    const promise = (async () => {
      while (state.groups.length < count) {
        if (session !== state.hydrationSession) return;
        if (isAnyCommandEditorActive()) {
          await new Promise((resolve) => window.setTimeout(resolve, 120));
          continue;
        }
        const start = state.groups.length;
        const next = Math.min(count, start + stepSize);
        await ensureGroupCountChunked(next, rowBuildChunkSize);
        if (session !== state.hydrationSession) return;
        if (next > start) {
          if (next > CHUNKED_APPLY_THRESHOLD) {
            await applyStateToTableChunked(applyChunkSize, null, start, next, applyOptions);
          } else {
            applyStateToTable({ ...(applyOptions || {}), rangeStart: start, rangeEnd: next, finalize: true });
          }
        }
        if (session !== state.hydrationSession) return;
        if (lowPriority) {
          await new Promise((resolve) => window.setTimeout(resolve, 0));
        } else {
          await yieldToBrowser();
        }
      }
    })();
    state.hydrationPromise = promise;
    try {
      await promise;
    } finally {
      if (state.hydrationPromise === promise) state.hydrationPromise = null;
      if (session === state.hydrationSession && !state.hydrationPromise && !state.hydrationQueued) {
        updateHydrationStatusUi(false);
      }
    }
    if (session !== state.hydrationSession) return;
    if (options.reapplyFilters !== false) applyFilters();
  }

  function queueBackgroundHydrationToFull() {
    const total = Array.isArray(state.combos) ? state.combos.length : 0;
    if (!total || state.groups.length >= total) return;
    if (isAnyCommandEditorActive()) {
      window.setTimeout(() => queueBackgroundHydrationToFull(), 120);
      return;
    }
    if (state.hydrationQueued || state.hydrationPromise) return;
    const session = state.hydrationSession;
    state.hydrationQueued = true;
    updateHydrationStatusUi(true);
    window.setTimeout(() => {
      state.hydrationQueued = false;
      if (session !== state.hydrationSession) return;
      void hydrateGroupsToTarget(total, {
        reapplyFilters: true,
        lowPriority: true,
        stepSize: BACKGROUND_HYDRATE_STEP,
        rowBuildChunkSize: BACKGROUND_GROUP_BUILD_CHUNK,
        applyChunkSize: BACKGROUND_APPLY_CHUNK,
        applyOptions: {
          disableWarningRefresh: true,
          skipDerivedCalc: true,
          skipFrameMeterRender: true,
        },
      });
    }, 0);
  }

  function ensureSaveStatusUi() {
    if (ui.saveStatus) return;
    const host = ui.comboView || qs('comboView');
    if (!host) return;
    const el = document.createElement('div');
    el.id = 'comboSaveStatus';
    el.className = 'combo-save-status';
    el.setAttribute('aria-live', 'polite');
    host.appendChild(el);
    ui.saveStatus = el;
  }

  function ensureHydrationStatusUi() {
    if (ui.hydrationStatus) return;
    const host = ui.comboView || qs('comboView');
    if (!host) return;
    let el = qs('comboLoadingStatus');
    if (!el) {
      el = document.createElement('div');
      el.id = 'comboLoadingStatus';
      el.className = 'combo-loading-status hidden';
      el.setAttribute('aria-live', 'polite');
      el.textContent = 'Loading...';
      host.appendChild(el);
    }
    ui.hydrationStatus = el;
  }

  function ensureLoadingOverlayUi() {
    if (ui.loadingOverlay && ui.loadingOverlay.isConnected) return;
    let el = qs('comboLoadingOverlay');
    if (!el) {
      el = document.createElement('div');
      el.id = 'comboLoadingOverlay';
      el.className = 'combo-loading-overlay';
      el.style.display = 'none';
      document.body.appendChild(el);
    }
    ui.loadingOverlay = el;
  }

  function positionHydrationStatusUi() {
    ensureHydrationStatusUi();
    if (!ui.hydrationStatus) return;
    if (state.importLoading || state.hydrationLoading) {
      ui.hydrationStatus.style.left = '50%';
      ui.hydrationStatus.style.top = '50%';
      return;
    }
    const tableScroll = qs('comboTableScroll');
    if (tableScroll && tableScroll.parentElement) {
      const centerX = tableScroll.offsetLeft + (tableScroll.clientWidth / 2);
      const centerY = tableScroll.offsetTop + (tableScroll.clientHeight / 2);
      ui.hydrationStatus.style.left = `${Math.round(centerX)}px`;
      ui.hydrationStatus.style.top = `${Math.round(centerY)}px`;
      return;
    }
    ui.hydrationStatus.style.left = '50%';
    ui.hydrationStatus.style.top = '50%';
  }

  function syncLoadingStatusUi() {
    ensureHydrationStatusUi();
    ensureLoadingOverlayUi();
    if (!ui.hydrationStatus) return;
    const loading = !!state.importLoading;
    if (loading) {
      ui.hydrationStatus.style.position = 'fixed';
      ui.hydrationStatus.style.left = '50%';
      ui.hydrationStatus.style.top = '50%';
      ui.hydrationStatus.style.transform = 'translate(-50%, -50%)';
      ui.hydrationStatus.style.zIndex = '10000';
      ui.hydrationStatus.textContent = 'Loading...';
      ui.hydrationStatus.classList.remove('hidden');
      if (ui.loadingOverlay) ui.loadingOverlay.style.display = '';
      return;
    }
    ui.hydrationStatus.classList.add('hidden');
    ui.hydrationStatus.style.position = '';
    ui.hydrationStatus.style.left = '';
    ui.hydrationStatus.style.top = '';
    ui.hydrationStatus.style.transform = '';
    ui.hydrationStatus.style.zIndex = '';
    if (ui.loadingOverlay) ui.loadingOverlay.style.display = 'none';
  }

  function setImportLoadingUi(loading) {
    state.importLoading = !!loading;
    syncLoadingStatusUi();
  }

  function updateHydrationStatusUi(loading) {
    state.hydrationLoading = !!loading;
    syncLoadingStatusUi();
  }

  function refreshCommandDisplayOnly() {
    const active = getComboLang();
    state.groups.forEach((group) => {
      const commandInput = group && group.inputs ? group.inputs.command : null;
      if (!commandInput || !commandInput.classList || !commandInput.classList.contains('cmd-input')) return;
      const combo = state.combos[group.index] || defaultCombo();
      commandInput.textContent = formatCommandForDisplay(combo.command || '', active);
    });
  }

  function ensureNotationDisplayControl() {
    // Display style selector has been retired. Keep canonical/buttons display only.
    const legacy = qs('comboNotationStyleSelect');
    if (legacy && legacy.parentElement) legacy.parentElement.removeChild(legacy);
    ui.notationStyleSelect = null;
    state.notationDisplayStyle = 'default';
  }

  function ensureFrameVersionUi() {
    // Data version display has been retired; keep function for compatibility.
    ui.frameVersionInfo = null;
  }

  function ensureGameVersionUi() {
    // Game version is shown in the global header.
    ui.gameVersionInfo = null;
  }

  function getCurrentFrameVersionForCombo() {
    const fromBody = (document.body && document.body.dataset && document.body.dataset.frameDataVersion) || '';
    if (fromBody) return String(fromBody).trim();
    if (typeof window.getCurrentFrameDataVersion === 'function') {
      const fromApi = window.getCurrentFrameDataVersion();
      if (fromApi) return String(fromApi).trim();
    }
    return '2026.05.28';
  }

  function updateComboFrameVersionInfo(lang) {
    return;
  }

  function getSelectedComboGameVersion() {
    const idx = Number(state.selectedGroup);
    if (!Number.isFinite(idx) || idx < 0) return '';
    const combo = state.combos[idx];
    return combo ? String(combo.game_version || '').trim() : '';
  }

  function updateComboGameVersionInfo(lang) {
    if (!ui.gameVersionInfo) return;
    const active = lang || getComboLang();
    const prefix = comboT('ui.game_version_prefix', active) || 'Game Ver';
    const value = getSelectedComboGameVersion() || getCurrentFrameVersionForCombo();
    ui.gameVersionInfo.textContent = `${prefix}: ${value}`;
  }

  function updateSaveStatusUI(dirty, recovery = false) {
    if (!ui.saveStatus) return;
    if (dirty && state.lastSaveError) {
      ui.saveStatus.textContent = (getComboLang() === 'en')
        ? 'Save failed (see console)'
        : '保存失敗 (コンソール参照)';
      ui.saveStatus.classList.add('dirty');
      ui.saveStatus.classList.add('save-failed');
      ui.saveStatus.title = String(state.lastSaveError || '');
      return;
    }
    ui.saveStatus.classList.remove('save-failed');
    const key = recovery ? 'save_status_recovered' : (dirty ? 'save_status_unsaved' : 'save_status_saved');
    ui.saveStatus.textContent = comboMsg(key);
    ui.saveStatus.classList.toggle('dirty', !!dirty);
    ui.saveStatus.classList.toggle('recovered', !!recovery);
    const ts = Number(state.lastSavedAt);
    ui.saveStatus.title = ts > 0 ? new Date(ts).toLocaleString() : '';
  }

  function bindDirtyStateGuards() {
    if (dirtyStateGuardsBound) return;
    dirtyStateGuardsBound = true;
    window.addEventListener('beforeunload', (ev) => {
      if (!state.isDirty) return;
      // Do not force-save on unload. This allows explicit DevTools storage
      // deletion to remain deleted after refresh.
      ev.preventDefault();
      ev.returnValue = '';
    });
  }

  function bindFrameVersionEvents() {
    if (frameVersionEventsBound) return;
    frameVersionEventsBound = true;
    document.addEventListener('lm:frame-version-changed', () => {
      updateComboGameVersionInfo(getComboLang());
    });
  }

  function loadVendorScript(src) {
    if (vendorScriptPromises[src]) return vendorScriptPromises[src];
    vendorScriptPromises[src] = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        if (existing.dataset.loaded === 'true') {
          resolve();
          return;
        }
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = src;
      script.defer = true;
      script.onload = () => {
        script.dataset.loaded = 'true';
        resolve();
      };
      script.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(script);
    });
    return vendorScriptPromises[src];
  }

  async function ensureVendorLoaded({ excel = false, zip = false } = {}) {
    const promises = [];
    if (zip && !window.JSZip) {
      promises.push(loadVendorScript('assets/vendor/jszip.min.js'));
    }
    if (excel && !window.ExcelJS) {
      promises.push(loadVendorScript('assets/vendor/exceljs.min.js'));
    }
    if (promises.length) {
      await Promise.all(promises);
    }
  }

  async function init() {
    const perfMark = createPerfLogger('init');
    ui.table = qs('Table1');
    if (!ui.table) return;
    if (PERF_ENABLED && FRAME_METER_DISABLED) {
      // eslint-disable-next-line no-console
      console.info('[LM PERF] frame meter render disabled (nofm=1)');
    }
    clearFrameMeterHtmlCacheIfActiveOnly();
    ui.comboView = qs('comboView');
    if (ui.comboView) ui.comboView.classList.remove('combo-ready');
    await ensureComboCalcIndexLoaded();

    if (ui.table.style.left) ui.table.dataset.baseLeft = ui.table.style.left;
    if (ui.table.style.top) ui.table.dataset.baseTop = ui.table.style.top;
    if (ui.table.style.width) ui.table.dataset.baseWidth = ui.table.style.width;
    if (ui.table.style.height) ui.table.dataset.baseHeight = ui.table.style.height;
    if (!ui.table.dataset.baseStyle) {
      ui.table.dataset.baseStyle = ui.table.getAttribute('style') || '';
    }
    ['Table2', 'Table3', 'Table4', 'Table5'].forEach((id) => {
      const el = qs(id);
      if (!el) return;
      if (el.style.left) el.dataset.baseLeft = el.style.left;
      if (el.style.top) el.dataset.baseTop = el.style.top;
    });

    ui.comboView = qs('comboView');
    ui.search = qs('SiteSearch1');
    ui.searchBtn = qs('Button1');
    ui.filterBtn = qs('Button2');
    ui.exportBtn = qs('Button3');
    ui.importBtn = qs('Button4');
    ui.notationBtn = qs('comboNotationBtn');
    ui.notationStyleSelect = null;
    ui.exportMenu = qs('comboExportMenu');
    ui.exportWrapper = qs('comboExportWrapper');
    ui.saveStatus = qs('comboSaveStatus');
    ui.hydrationStatus = qs('comboLoadingStatus');
    ui.gameVersionInfo = qs('comboGameVersionInfo');
    ui.charBtn = qs('wb_Image1');
    ui.charImg = qs('Image1');
    ui.tabClassic = qs('comboTabClassic') || qs('Image3');
    ui.tabModern = qs('comboTabModern') || qs('Image2');
    ui.charBtnTree = qs('treeCharBtn');
    ui.charImgTree = qs('treeCharImg');
    ui.tabClassicTree = qs('treeTabClassic');
    ui.tabModernTree = qs('treeTabModern');
    ui.keymapTable = qs('Table3');
    ui.deviceSelect = qs('comboDeviceSelect');
    ui.customizeBtn = qs('comboCustomizeBtn');

    setupCustomizeControls();
    initComboTreePanel();
    ensureSaveStatusUi();
    ensureHydrationStatusUi();
    ensureNotationDisplayControl();
    ensureGameVersionUi();
    ensureGlobalLayoutControl();
    bindDirtyStateGuards();
    bindFrameVersionEvents();
    ensureVersionColumn();
    ensureOutcomeColumns();
    removeFirstColumn();
    mergeMainTableHeader();
    mergeTrailingHeaderRowspan();
    ensureComboColumns();
    ensureComboTableSections();
    cacheHeaderBaseSpans(ui.table, true);
    cacheHeaderBaseLabels(ui.table, true);
    state.baseColumnEntries = buildComboColumnEntriesFromHeader(ui.table);
    perfMark('base table prep');
    buildGroups();
    perfMark('buildGroups');
    buildInputs();
    perfMark('buildInputs');
    initSortHeaders();
    bindComboHeaderContextMenu(ui.table);
    applyComboColumnWidths();
    const persistedComboCharacter = getPersistedComboCharacter();
    const frameCharacter = resolveCharacterSlug(
      (document.body && document.body.dataset && document.body.dataset.currentCharSlug) || '',
    ) || '';
    state.currentCharacter = persistedComboCharacter || frameCharacter || getCharacterSlugFromUi();
    if (ui.comboView) ui.comboView.dataset.character = state.currentCharacter;
    applyComboPortrait(state.currentCharacter);
    if (state.currentCharacter) persistComboCharacter(state.currentCharacter);
    cleanupStorageBuckets();
    perfMark('cleanupStorageBuckets');
    loadUiPrefs();
    resetHydrationState();
    loadState();
    perfMark('loadState');
    setUiLayoutMode(state.uiLayout, { save: false });
    loadNotationUnknownRules();
    ensureSampleCombo();
    syncFirstRowSampleForCurrentMode();
    perfMark('load prefs/sample');
    resetRenderLimitForCurrentData({ keepCurrent: false });
    const fullTarget = getRenderTargetCount();
    const initialTarget = getFastBootTarget(fullTarget);
    if (isVirtualScrollEnabled()) {
      ensureVirtualSpacers();
      ensureVirtualPoolSize(getVirtualPoolTarget());
    } else {
      trimGroupCount(initialTarget);
      if (initialTarget > CHUNKED_APPLY_THRESHOLD) {
        await ensureGroupCountChunked(initialTarget, GROUP_BUILD_CHUNK, perfMark);
      } else {
        ensureGroupCount(initialTarget);
      }
    }
    perfMark(`ensureGroupCount (${initialTarget}/${state.combos.length} combos)`);
    if (state.groups.length > CHUNKED_APPLY_THRESHOLD) {
      await applyStateToTableChunked(TABLE_APPLY_CHUNK, perfMark, 0, state.groups.length, {
        skipHeavyVisuals: true,
        skipDerivedCalc: true,
        skipFrameMeterRender: true,
      });
    } else {
      applyStateToTable({ skipHeavyVisuals: true, skipDerivedCalc: true, skipFrameMeterRender: true });
    }
    if (state.sort && state.sort.field) {
      applySort(state.sort.field, state.sort.direction === -1 ? -1 : 1);
    }
    perfMark('applyStateToTable');
    bindEvents();
    bindRowToggles();
    if (state.autoInputEnabled !== false && getPerfRowCount() <= DERIVED_AUTO_REFRESH_MAX_LOADED_ROWS) {
      refreshDerivedDamageForAllRows();
    }
    bindCrudButtons();
    ensureColumnPresetControls();
    applyColumnPreset(state.columnPreset);
    syncAkiPoisonVariantColumns();
    applyFilters();
    perfMark('applyFilters');
    ensureTableScrollContainer();
    initComboDragScroll();
    bindVirtualScroll();
    layoutInputButtons();
    layoutHeaderActions();
    perfMark('layout');
    ensureLoadMoreControl();
    updateLoadMoreControl();
    bindComboTabSizing();
    setControlMode(state.controlMode || 'classic');
    perfMark('setControlMode');
    updateGamepadPolling();
    applyComboLanguage(getComboLang());
    applyAutoTagsForLoadedRows();
    scheduleTopTagRefresh();
    perfMark(`done (groups=${state.groups.length})`);
    if (ui.comboView) ui.comboView.classList.add('combo-ready');
  }

  function buildGroups() {
    const rows = Array.from(ui.table.querySelectorAll('tr'));
    const dataRows = rows.filter((row) => !row.querySelector('th'));
    const groups = [];
    let current = null;
    const fallbackOrder = ['frame_meter', 'command', 'buttons', 'notes'];
    const hasCompleteRows = (group) =>
      !!(group
        && group.rows
        && group.rows.frame_meter
        && group.rows.command
        && group.rows.buttons
        && group.rows.notes);
    const fallbackLabels = {
      frame_meter: comboT('rows.frame_meter') || 'フレームメーター',
      command: comboT('rows.command') || 'コマンド',
      buttons: comboT('rows.buttons') || 'ボタン',
      notes: comboT('rows.notes') || '備考',
    };
    let sawLabel = false;

    dataRows.forEach((row) => {
      let label = getRowLabel(row);
      if (label) {
        sawLabel = true;
      } else if (sawLabel && current) {
        const slot = Math.max(0, current.rowList.length % fallbackOrder.length);
        label = fallbackOrder[slot] || '';
        if (label) {
          const cells = row.querySelectorAll('td');
          const labelCell = cells[0];
          if (labelCell && !labelCell.textContent.trim()) {
            const target = labelCell.querySelector('p') || labelCell;
            target.textContent = fallbackLabels[label] || '';
          }
        }
      }
      if (!label) return;
      const shouldStart = label === 'frame_meter' || (!current && label === 'command');
      if (shouldStart) {
        current = {
          index: groups.length,
          rows: {},
          inputs: {},
          rowList: [],
        };
        groups.push(current);
      }
      if (!current) return;
      row.dataset.row = String(current.index);
      row.dataset.rowLabel = label || '';
      current.rowList.push(row);
      if (label && !current.rows[label]) current.rows[label] = row;
    });

    while (groups.length && !hasCompleteRows(groups[groups.length - 1])) {
      const trailing = groups.pop();
      if (trailing && Array.isArray(trailing.rowList)) {
        trailing.rowList.forEach((row) => row.remove());
      }
    }
    dataRows.forEach((row) => {
      if (!row.dataset.row) row.remove();
    });

    groups.forEach((group, idx) => {
      const isEven = idx % 2 === 0;
      group.rowList.forEach((row, rowIdx) => {
        const rowLabel = (row.dataset.rowLabel || getRowLabel(row) || fallbackOrder[rowIdx % fallbackOrder.length] || '');
        row.dataset.rowLabel = rowLabel;
        row.classList.add('combo-group-row');
        row.classList.add(isEven ? 'combo-group-even' : 'combo-group-odd');
        if (rowLabel === 'frame_meter') row.classList.add('combo-group-start');
        if (rowIdx === group.rowList.length - 1) row.classList.add('combo-group-end');
        if (rowLabel === 'command') row.classList.add('combo-row-command');
        if (rowLabel === 'buttons') row.classList.add('combo-row-buttons');
        if (rowLabel === 'notes') row.classList.add('combo-row-notes');
        if (rowLabel === 'frame_meter') row.classList.add('combo-row-frame');
        if (rowLabel === 'frame_meter') ensureFrameMeterLabelBreak(row, idx);
      });
    });

    state.groups = groups;
    state.combos = groups.map((_, idx) => (idx === 0 ? buildDefaultFirstCombo() : defaultCombo()));
  }

  function buildInputs() {
    state.groups.forEach((group) => {
      buildCommandRow(group);
      buildButtonsRow(group);
      buildNotesRow(group);
      buildFrameRow(group);
    });
  }

  function ensureComboColumns() {
    if (!ui.table) return;
    const headerRow = ui.table.querySelector('tr');
    if (!headerRow) return;
    const subHeaderRow = headerRow.nextElementSibling;

    const normalize = (text) =>
      String(text || '')
        .replace(/\u00a0/g, ' ')
        .replace(/\s+/g, '')
        .trim();

    const findColumnIndexByText = (row, text) => {
      if (!row) return null;
      const targets = Array.isArray(text) ? text : [text];
      const normalizedTargets = targets.map((value) => normalize(value));
      let col = 1;
      for (const cell of Array.from(row.children)) {
        const span = Number(cell.getAttribute('colspan') || 1);
        const cellText = normalize(cell.textContent);
        if (normalizedTargets.some((target) => cellText.includes(target))) return col;
        col += span;
      }
      return null;
    };

    const insertCellAt = (row, colIndex, tagName) => {
      if (!row || !colIndex) return;
      let col = 1;
      for (const cell of Array.from(row.children)) {
        const span = Number(cell.getAttribute('colspan') || 1);
        if (colIndex <= col) {
          const newCell = document.createElement(tagName);
          newCell.className = cell.className || '';
          const p = document.createElement('p');
          p.style.fontSize = '13px';
          p.style.lineHeight = '16px';
          p.innerHTML = '&nbsp;';
          newCell.appendChild(p);
          row.insertBefore(newCell, cell);
          return;
        }
        col += span;
      }
      const newCell = document.createElement(tagName);
      newCell.className = row.lastElementChild ? row.lastElementChild.className : '';
      const p = document.createElement('p');
      p.style.fontSize = '13px';
      p.style.lineHeight = '16px';
      p.innerHTML = '&nbsp;';
      newCell.appendChild(p);
      row.appendChild(newCell);
    };

    const positionCol = findColumnIndexByText(subHeaderRow || headerRow, ['位置', 'Position']);
    const frameCol = findColumnIndexByText(headerRow, ['フレーム差', 'FrameAdv']);
    const interruptCol = findColumnIndexByText(headerRow, ['割込', 'Interrupt']);
    const driveDeltaCol = findColumnIndexByText(headerRow, ['Dゲージ増減', 'DriveΔ']);
    const driveDeltaOppCol = driveDeltaCol ? driveDeltaCol + 1 : null;
    const driveEfficiencyCol = findColumnIndexByText(headerRow, ['Dゲージ効率', 'DriveEff']);
    const saDeltaCol = findColumnIndexByText(headerRow, ['SAゲージ増減', 'SAΔ']);
    const saDeltaOppCol = saDeltaCol ? saDeltaCol + 1 : null;
    const dGuardCol = findColumnIndexByText(subHeaderRow || headerRow, ['ガード時', 'Blocked']);

    const distanceCol = positionCol;
    const safeJumpCol = frameCol ? frameCol + 1 : null;
    const okiCol = interruptCol ? interruptCol + 1 : null;

    const expectedCols = buildCellMatrixFromRows([headerRow, subHeaderRow].filter(Boolean), {
      table: ui.table,
    }).colCount;
    const insertCols = Array.from(new Set([
      okiCol,
      safeJumpCol,
      distanceCol,
      saDeltaOppCol,
      driveDeltaOppCol,
      dGuardCol ? dGuardCol + 2 : null,
      dGuardCol ? dGuardCol + 1 : null,
      dGuardCol,
    ].filter(Boolean))).sort((a, b) => b - a);

    const rows = Array.from(ui.table.querySelectorAll('tr'));
    rows.forEach((row) => {
      if (row === headerRow || row === subHeaderRow) return;
      let rowCols = Array.from(row.children).reduce(
        (sum, cell) => sum + Number(cell.getAttribute('colspan') || 1),
        0,
      );
      if (rowCols > expectedCols) {
        while (rowCols > expectedCols && row.lastElementChild) {
          const lastCell = row.lastElementChild;
          const span = Number(lastCell.getAttribute('colspan') || 1);
          rowCols -= span;
          lastCell.remove();
        }
      }
      if (rowCols >= expectedCols) return;
      let currentCols = rowCols;
      insertCols.forEach((colIndex) => {
        if (currentCols >= expectedCols) return;
        insertCellAt(row, colIndex, 'td');
        currentCols += 1;
      });
      if (currentCols < expectedCols) {
        const missing = expectedCols - currentCols;
        const refCell = row.lastElementChild || null;
        for (let i = 0; i < missing; i += 1) {
          insertCellAt(row, currentCols + 1, 'td');
          currentCols += 1;
        }
      }
    });
  }

  function initSortHeaders() {
    if (!ui.table || !state.groups.length) return;
    const headerRow = ui.table.querySelector('tr');
    if (!headerRow) return;
    const subHeaderRow = headerRow.nextElementSibling;

    const columnMap = {};
    const firstGroup = state.groups[0];
    const sortableFields = new Set([...FIELD_ORDER, 'game_version']);
    [...FIELD_ORDER, 'game_version'].forEach((field) => {
      if (!sortableFields.has(field)) return;
      const input = firstGroup.inputs[field];
      if (!input) return;
      const cell = input.closest('td,th');
      if (!cell) return;
      const colIndex = getCellColumnIndex(cell);
      if (!colIndex) return;
      columnMap[colIndex] = field;
    });
    const headerRowsForMatrix = [headerRow, subHeaderRow].filter(Boolean);
    const headerMatrixInfo = buildCellMatrixFromRows(headerRowsForMatrix, { table: ui.table });
    const headerCellPositions = headerMatrixInfo && headerMatrixInfo.cellPositions
      ? headerMatrixInfo.cellPositions
      : new Map();
    const headerMatrix = headerMatrixInfo && headerMatrixInfo.matrix ? headerMatrixInfo.matrix : [];
    const subHeaderMatrixIndex = subHeaderRow ? headerRowsForMatrix.indexOf(subHeaderRow) : -1;

    const makeSortable = (cell, field) => {
      if (!cell || !field) return;
      cell.classList.add('combo-sortable');
      cell.dataset.sortField = field;
      if (cell.tabIndex < 0) cell.tabIndex = 0;
      cell.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        handleColumnSelectionRequest(cell, ev);
      });
    };

    const applyDatasetSort = (row) => {
      if (!row) return;
      Array.from(row.children).forEach((cell) => {
        const field = cell.dataset ? cell.dataset.sortField : '';
        if (field) makeSortable(cell, field);
      });
    };

    applyDatasetSort(headerRow);
    applyDatasetSort(subHeaderRow);

    const headerCells = Array.from(headerRow.children);
    const comboHeader = headerCells.find((cell) => {
      const text = normalizeComboLabel(cell.textContent || '');
      return text.includes('コンボ') || text.includes('combo');
    });
    if (comboHeader) makeSortable(comboHeader, '__combo_first__');

    const controlHeader = headerCells.find((cell) => {
      const text = normalizeComboLabel(cell.textContent || '');
      return text.includes('操作方法') || text.includes('control');
    });
    if (controlHeader) makeSortable(controlHeader, 'command');

    const controlCol = Object.keys(columnMap).find((col) => columnMap[col] === 'control_mode');
    if (subHeaderRow && controlCol) {
      const rowCells = subHeaderMatrixIndex >= 0 ? (headerMatrix[subHeaderMatrixIndex] || []) : [];
      const cell = rowCells[Number(controlCol)];
      if (cell && cell.parentElement === subHeaderRow) makeSortable(cell, 'control_mode');
    }

    headerCells.forEach((cell) => {
      const span = Number(cell.getAttribute('colspan') || 1);
      if (span !== 1) return;
      const colIndex = getCellColumnIndex(cell);
      const field = columnMap[colIndex];
      if (field) makeSortable(cell, field);
    });

    if (subHeaderRow) {
      Array.from(subHeaderRow.children).forEach((cell) => {
        const pos = headerCellPositions.get(cell);
        if (!pos) return;
        let mappedField = '';
        for (let col = pos.col; col < pos.col + pos.colspan; col += 1) {
          if (columnMap[col]) {
            mappedField = columnMap[col];
            break;
          }
        }
        if (mappedField) makeSortable(cell, mappedField);
      });
    }
  }

  function applySort(field, direction) {
    if (!field || !state.combos.length) return;
    restorePreFilterComboOrder();
    const dir = direction || 1;
    const currentSelectedCombo = Number.isFinite(state.selectedGroup)
      ? state.combos[state.selectedGroup]
      : null;
    const sorted = state.combos.map((combo, idx) => ({
      combo: state.combos[idx] || defaultCombo(),
      originalIndex: idx,
    }));

    sorted.sort((a, b) => {
      const result = compareComboField(a.combo, b.combo, field);
      if (result !== 0) return result * dir;
      return (a.originalIndex - b.originalIndex) * dir;
    });

    if (isVirtualScrollEnabled() && Array.isArray(state.virtual && state.virtual.rowHeights)) {
      const nextHeights = sorted.map((item) => {
        const src = Number(item.originalIndex);
        const prev = state.virtual.rowHeights[src];
        return Number(prev) || Number(state.virtual.avgHeight) || 72;
      });
      state.virtual.rowHeights = nextHeights;
      state.virtual.needsPrefixRebuild = true;
    }
    state.combos = sorted.map((item) => item.combo);

    if (isVirtualScrollEnabled()) {
      applyFilters();
    } else {
      state.groups.forEach((group, idx) => {
        group.index = idx;
        const isEven = idx % 2 === 0;
        group.rowList.forEach((row) => {
          row.dataset.row = String(idx);
          row.classList.toggle('combo-group-even', isEven);
          row.classList.toggle('combo-group-odd', !isEven);
          row.classList.toggle('selected', false);
        });
        Object.values(group.inputs).forEach((input) => {
          if (input && input.dataset) input.dataset.row = String(idx);
        });
      });
      applyStateToTable({ rangeStart: 0, rangeEnd: state.groups.length, finalize: true });
      applyFilters();
    }

    if (currentSelectedCombo) {
      const newIndex = state.combos.findIndex((combo) => combo === currentSelectedCombo);
      if (newIndex >= 0 && newIndex < state.combos.length) {
        state.selectedGroup = newIndex;
        setSelectedGroup(newIndex, { scroll: false });
      } else {
        state.selectedGroup = -1;
        setSelectedGroup(-1, { scroll: false });
      }
    } else {
      state.selectedGroup = -1;
      setSelectedGroup(-1, { scroll: false });
    }

    state.sort.field = field;
    state.sort.direction = dir;
    updateSortIndicators();
    saveUiPrefs();
    persist({ immediate: true, dirty: false });
    updateLoadMoreControl();
  }

  function remapLoadedGroupIndices() {
    state.groups.forEach((group, idx) => {
      group.index = idx;
      const isEven = idx % 2 === 0;
      group.rowList.forEach((row) => {
        row.dataset.row = String(idx);
        row.classList.toggle('combo-group-even', isEven);
        row.classList.toggle('combo-group-odd', !isEven);
        row.classList.toggle('selected', false);
      });
      Object.values(group.inputs).forEach((input) => {
        if (input && input.dataset) input.dataset.row = String(idx);
      });
    });
  }

  function applyHeaderFilterSort() {
    if (isVirtualScrollEnabled()) return;
    if (!Array.isArray(state.combos) || !state.combos.length) return;
    const field = resolveHeaderOperationField(state.filters.headerField || '');
    const rawValues = Array.isArray(state.filters.headerValues) ? state.filters.headerValues : [];
    if (!field || !rawValues.length) return;
    const filterValues = (field === 'command' || field === 'buttons')
      ? rawValues.map((v) => canonicalizeCommandForStorage(normalizeDisplayCommandInput(String(v == null ? '' : v), { applyUnknownRules: false })))
      : rawValues;
    const isMatch = (combo) => combo && headerFilterValueMatches(getHeaderFilterRawValue(combo, field), filterValues);
    // Only sort if there are unloaded matches beyond current loaded range
    const loadedCount = state.groups.length;
    const hasUnloadedMatch = state.combos.slice(loadedCount).some(isMatch);
    if (!hasUnloadedMatch) return;
    if (!state.preFilterComboOrder) {
      state.preFilterComboOrder = state.combos.slice();
    }
    // Stable sort: matching combos first, preserving relative order within each group
    state.combos = state.combos
      .map((combo, i) => ({ combo, i, rank: isMatch(combo) ? 0 : 1 }))
      .sort((a, b) => a.rank - b.rank || a.i - b.i)
      .map((item) => item.combo);
    remapLoadedGroupIndices();
    applyStateToTable({ rangeStart: 0, rangeEnd: loadedCount, finalize: true });
  }

  function restorePreFilterComboOrder() {
    if (!Array.isArray(state.preFilterComboOrder)) return;
    const currentSelected = Number.isFinite(state.selectedGroup)
      ? state.combos[state.selectedGroup]
      : null;
    state.combos = state.preFilterComboOrder;
    state.preFilterComboOrder = null;
    if (isVirtualScrollEnabled()) {
      applyFilters();
    } else {
      remapLoadedGroupIndices();
      applyStateToTable({ rangeStart: 0, rangeEnd: state.groups.length, finalize: true });
    }
    if (currentSelected) {
      const newIdx = state.combos.findIndex((c) => c === currentSelected);
      const max = isVirtualScrollEnabled() ? getComboCount() : state.groups.length;
      if (newIdx >= 0 && newIdx < max) {
        state.selectedGroup = newIdx;
        setSelectedGroup(newIdx, { scroll: false });
      }
    }
  }

  function compareComboField(aCombo, bCombo, field) {
    if (field === '__combo_first__') {
      return compareFirstMove(aCombo, bCombo);
    }
    if (NUMERIC_FIELDS.has(field)) {
      return compareNumbers(aCombo[field], bCombo[field]);
    }
    const aVal = normalizeSortString(aCombo[field]);
    const bVal = normalizeSortString(bCombo[field]);
    if (!aVal && !bVal) return 0;
    if (!aVal) return 1;
    if (!bVal) return -1;
    return aVal.localeCompare(bVal, 'ja', { numeric: true, sensitivity: 'base' });
  }

  function normalizeSortString(value) {
    if (value == null) return '';
    if (Array.isArray(value)) return value.join(' ').trim().toLowerCase();
    return String(value).trim().toLowerCase();
  }

  function compareNumbers(aValue, bValue) {
    const aNum = toSortableNumber(aValue);
    const bNum = toSortableNumber(bValue);
    if (aNum == null && bNum == null) return 0;
    if (aNum == null) return 1;
    if (bNum == null) return -1;
    return aNum - bNum;
  }

  function toSortableNumber(value) {
    const raw = String(value == null ? '' : value).replace(/,/g, '').trim();
    if (!raw) return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
  }

  function compareFirstMove(aCombo, bCombo) {
    const aKeys = getComboMoveKeys(aCombo);
    const bKeys = getComboMoveKeys(bCombo);
    const maxMoves = Math.max(aKeys.length, bKeys.length);
    for (let i = 0; i < maxMoves; i += 1) {
      const aKey = aKeys[i];
      const bKey = bKeys[i];
      if (!aKey && !bKey) return 0;
      if (!aKey) return -1;
      if (!bKey) return 1;
      const diff = compareKeyArray(aKey, bKey);
      if (diff !== 0) return diff;
    }
    return 0;
  }

  function compareKeyArray(aKey, bKey) {
    const maxLen = Math.max(aKey.length, bKey.length);
    for (let i = 0; i < maxLen; i += 1) {
      const aVal = aKey[i];
      const bVal = bKey[i];
      if (aVal === bVal) continue;
      if (aVal == null) return 1;
      if (bVal == null) return -1;
      const aType = typeof aVal;
      const bType = typeof bVal;
      if (aType === 'string' || bType === 'string') {
        return String(aVal).localeCompare(String(bVal), 'ja', { numeric: true, sensitivity: 'base' });
      }
      return aVal > bVal ? 1 : -1;
    }
    return 0;
  }

  function getComboMoveKeys(combo) {
    const command = stripSupportedBracketMetaTokens(String(combo.command || '').trim());
    if (!command) return [];
    const tokens = command.split(/\s+/).filter(Boolean);
    const separators = new Set(['>', '>>', '-', 'or', 'OR', '[]']);
    const moves = [];
    let i = 0;
    while (i < tokens.length) {
      let token = tokens[i];
      if (separators.has(token)) {
        i += 1;
        continue;
      }
      let isJump = false;
      if (token.toLowerCase() === 'jump') {
        isJump = true;
        i += 1;
        token = tokens[i] || '';
      }
      if (!token) break;
      const { key, consumed } = getMoveKey(tokens, i, isJump);
      if (key) moves.push(key);
      i += Math.max(consumed, 1);
    }
    return moves;
  }

  function getMoveKey(tokens, index, isJump) {
    const token = tokens[index] || '';
    const nextToken = tokens[index + 1] || '';
    const nextToken2 = tokens[index + 2] || '';
    const normalized = token.toUpperCase();
    const normalizedNext = nextToken.toUpperCase();
    const normalizedNext2 = nextToken2.toUpperCase();
    const normalStrength = {
      L: 0, LP: 0, LK: 0,
      M: 1, MP: 1, MK: 1,
      H: 2, HP: 2, HK: 2,
      P: 3, K: 3,
    };

    const buildNormalKey = (strength) => [0, strength, isJump ? 1 : 0, 0, normalized];
    const buildSpecialKey = (digits, strength, autoFlag) => {
      const category = isJump ? 0.8 : 1;
      const digitValue = digits == null ? 9999 : digits;
      const strengthValue = strength == null ? 3 : strength;
      return [category, digitValue, strengthValue, autoFlag ? 1 : 0, normalized];
    };

    if (Object.prototype.hasOwnProperty.call(normalStrength, normalized)) {
      return { key: buildNormalKey(normalStrength[normalized]), consumed: 1 };
    }
    if (token.includes('投げ')) {
      return { key: [0, 4, isJump ? 1 : 0, 0, normalized], consumed: 1 };
    }
    const saMatch = normalized.match(/SA\s*([123])/);
    if (saMatch) {
      return { key: [2, Number(saMatch[1]) || 0, 0, 0, normalized], consumed: 1 };
    }
    if (normalized === 'SA' && /^[123]$/.test(normalizedNext)) {
      return { key: [2, Number(normalizedNext) || 0, 0, 0, `SA${normalizedNext}`], consumed: 2 };
    }
    if (normalized === 'DR') return { key: [4, 0, 0, 0, normalized], consumed: 1 };
    if (normalized === 'DI') return { key: [5, 0, 0, 0, normalized], consumed: 1 };
    if (normalized === 'DASH' || normalized === '66' || normalized === '44') {
      return { key: [3, 0, 0, 0, normalized], consumed: 1 };
    }

    if (/^[1-9]$/.test(normalized)) {
      if (normalizedNext === 'AUTO' && normalizedNext2 === 'SP') {
        return { key: buildSpecialKey(Number(normalized), null, true), consumed: 3 };
      }
      if (normalizedNext === 'SP') {
        return { key: buildSpecialKey(Number(normalized), null, false), consumed: 2 };
      }
      if (normalizedNext === 'AUTO') {
        return { key: buildSpecialKey(Number(normalized), null, true), consumed: 2 };
      }
    }

    if (normalized === 'AUTO' && normalizedNext === 'SP') {
      return { key: buildSpecialKey(null, null, true), consumed: 2 };
    }
    if (normalized === 'AUTO') {
      const autoDirectional = normalizedNext.match(/^([1-9])(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H|SP|AUTO(?:L|M|H)?|ANY)$/);
      if (autoDirectional) {
        return { key: buildSpecialKey(Number(autoDirectional[1]), null, true), consumed: 2 };
      }
    }
    const compactAutoDirectional = normalized.match(/^AUTO([1-9])(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H|SP|AUTO(?:L|M|H)?|ANY)$/);
    if (compactAutoDirectional) {
      return { key: buildSpecialKey(Number(compactAutoDirectional[1]), null, true), consumed: 1 };
    }
    if (normalized === 'SP') {
      return { key: buildSpecialKey(null, null, false), consumed: 1 };
    }
    if (normalized === 'AUTO') {
      return { key: buildSpecialKey(null, null, true), consumed: 1 };
    }

    if (/\d/.test(normalized)) {
      const strengthMatch = normalized.match(/(L|M|H|LP|MP|HP|LK|MK|HK)$/);
      let strength = strengthMatch ? normalStrength[strengthMatch[1]] ?? 3 : null;
      if (strength == null && Object.prototype.hasOwnProperty.call(normalStrength, normalizedNext)) {
        strength = normalStrength[normalizedNext];
      }
      const digitsMatch = normalized.match(/(\d{2,4})/);
      const digits = digitsMatch ? Number(digitsMatch[1]) : 9999;
      const autoFlag = normalizedNext === 'AUTO' || normalizedNext2 === 'AUTO';
      return { key: buildSpecialKey(digits, strength ?? 3, autoFlag), consumed: 1 };
    }

    return { key: [99, 99, 99, 99, normalized], consumed: 1 };
  }

  function updateSortIndicators() {
    if (!ui.table) return;
    ui.table.querySelectorAll('.combo-sortable').forEach((cell) => {
      cell.dataset.sort = '';
    });
    if (ui.headerTable) {
      ui.headerTable.querySelectorAll('.combo-sortable').forEach((cell) => {
        cell.dataset.sort = '';
      });
    }
    if (!state.sort.field) return;
    const field = state.sort.field;
    const direction = state.sort.direction;
    const selector = `.combo-sortable[data-sort-field="${field}"]`;
    const cell = ui.table.querySelector(selector);
    if (cell) {
      cell.dataset.sort = direction === 1 ? 'asc' : 'desc';
    }
    if (ui.headerTable) {
      const headerCell = ui.headerTable.querySelector(selector);
      if (headerCell) {
        headerCell.dataset.sort = direction === 1 ? 'asc' : 'desc';
      }
    }
  }

  function buildCommandRow(group) {
    const row = group.rows.command;
    if (!row) return;
    const cells = row.querySelectorAll('td');
    if (!cells.length) return;
    const labelIndex = findLabelCellIndex(row, ['コマンド', 'command']);
    if (labelIndex < 0) return;
    const labelCell = cells[labelIndex];
    if (!labelCell) return;
    const labelCol = getCellColumnIndex(labelCell);
    if (!labelCol) return;
    const commandCell = getCellAtColumn(row, labelCol + 1);
    if (!commandCell) return;
    placeControl(commandCell, buildContentEditable('command', group));

    FIELD_ORDER.forEach((field, idx) => {
      const cell = getCellAtColumn(row, labelCol + 2 + idx);
      if (!cell) return;
      let control = null;
      if (field === 'control_mode') {
        control = buildSelect(field, group, [
          { value: '', label: '-' },
          { value: 'classic', label: comboValueLabel('classic', 'Classic') },
          { value: 'modern', label: comboValueLabel('modern', 'Modern') },
          { value: '両方', label: comboValueLabel('both', '両方') },
        ]);
      } else if (field === 'distance') {
        control = buildSelect(field, group, [
          { value: '', label: '-' },
          { value: '密着', label: comboValueLabel('close', '密着') },
          { value: 'å…ˆ端', label: comboValueLabel('tip', 'å…ˆ端') },
        ]);
      } else if (field === 'position') {
        control = buildSelect(field, group, [
          { value: '地上', label: comboValueLabel('ground', '地上') },
          { value: '空中', label: comboValueLabel('air', '空中') },
          { value: '壁', label: comboValueLabel('wall', '壁') },
          { value: '逆壁', label: comboValueLabel('reverse_wall', '逆壁') },
          { value: '壁付近', label: comboValueLabel('near_wall', '壁付近') },
          { value: '端端', label: comboValueLabel('far_wall', '端端') },
        ]);
      } else if (field === 'counter_type') {
        control = buildSelect(field, group, [
          { value: '', label: '-' },
          { value: 'C', label: 'C' },
          { value: 'PC', label: 'PC' },
        ]);
      } else if (field === 'bo_state') {
        control = buildSelect(field, group, [
          { value: '', label: '-' },
          { value: 'BO', label: 'BO' },
          { value: 'スタン', label: comboValueLabel('stun', 'スタン') },
        ]);
      } else if (field === 'vs_character') {
        control = buildSelect(field, group, [
          { value: '', label: '-' },
          { value: 'デカキャラ以外', label: comboValueLabel('no_big', 'デカキャラ以外') },
          { value: 'デカキャラのみ', label: comboValueLabel('big_only', 'デカキャラのみ') },
          { value: 'ザンギエフ', label: comboValueLabel('zangief', 'ザンギエフ') },
        ]);
      } else if (field === 'special_condition') {
        control = buildSpecialConditionTableControl(group);
      } else if (field === 'safe_jump') {
        control = buildSelect(field, group, [
          { value: '不可', label: comboValueLabel('no', '不可') },
          { value: '準', label: comboValueLabel('semi', '準') },
          { value: '後転可', label: comboValueLabel('safe_jump_backrise', '後転可') },
          { value: 'その場のみ', label: comboValueLabel('safe_jump_neutral_only', 'その場のみ') },
          { value: '後転可+その場めくり', label: comboValueLabel('safe_jump_backrise_crossup', '後転可+その場めくり') },
        ]);
      } else if (field === 'opponent_state') {
        control = buildSelect(field, group, [
          { value: '', label: '-' },
          { value: 'KD', label: comboValueLabel('kd', 'KD') },
          { value: 'HKD', label: comboValueLabel('hkd', 'HKD') },
          { value: 'Crumple', label: comboValueLabel('crumple', 'Crumple') },
          { value: 'Wall Bounce', label: comboValueLabel('wall_bounce', 'Wall Bounce') },
          { value: 'Wall Splat', label: comboValueLabel('wall_splat', 'Wall Splat') },
          { value: 'Launch', label: comboValueLabel('launch', 'Launch') },
        ]);
      } else if (field === 'side_switch') {
        control = buildSelect(field, group, [
          { value: '', label: '-' },
          { value: 'Yes', label: comboValueLabel('yes', 'Yes') },
          { value: 'No', label: comboValueLabel('no', 'No') },
        ]);
      } else if (field === 'interrupt') {
        control = buildSelect(field, group, [
          { value: '不可', label: comboValueLabel('no', '不可') },
          { value: '可', label: comboValueLabel('yes', '可') },
        ]);
      } else if (field === 'oki') {
        control = buildInput(field, group, { type: 'text' });
      } else if (
        field === 'drive_req'
        || field === 'sa_req'
        || field === 'drive_delta'
        || field === 'drive_delta_opponent'
        || field === 'drive_efficiency'
        || field === 'sa_delta'
        || field === 'sa_delta_opponent'
        || field === 'carry_distance'
        || field === 'end_distance'
      ) {
        control = buildInput(field, group, { type: 'number', step: '0.1' });
      } else {
        control = buildInput(field, group, { type: 'text' });
      }
      if (control) placeControl(cell, control);
    });
    const versionCell = getCellAtColumn(row, labelCol + 2 + FIELD_ORDER.length);
    if (versionCell) {
      placeControl(versionCell, buildSelect('game_version', group, getGameVersionOptions()));
    }
  }

  function buildButtonsRow(group) {
    const row = group.rows.buttons;
    if (!row) return;
    const cells = row.querySelectorAll('td');
    const labelIndex = findLabelCellIndex(row, ['ボタン', 'button']);
    if (labelIndex < 0) return;
    const labelCell = cells[labelIndex];
    if (!labelCell) return;
    const labelCol = getCellColumnIndex(labelCell);
    if (!labelCol) return;
    const targetCell = getCellAtColumn(row, labelCol + 1);
    if (!targetCell) return;
    const output = buildContentEditable('buttons', group);
    output.contentEditable = 'false';
    output.tabIndex = -1;
    output.classList.add('cmd-output');
    placeControl(targetCell, output);
  }

  function buildNotesRow(group) {
    const row = group.rows.notes;
    if (!row) return;
    const cells = row.querySelectorAll('td');
    const labelIndex = findLabelCellIndex(row, ['備考', 'note']);
    if (labelIndex < 0) return;
    const labelCell = cells[labelIndex];
    if (!labelCell) return;
    const labelCol = getCellColumnIndex(labelCell);
    if (!labelCol) return;
    const notesCell = getCellAtColumn(row, labelCol + 1);
    if (notesCell) {
      const notesInput = buildInput('combo_notes', group, { type: 'text' });
      notesInput.classList.add('align-left');
      placeControl(notesCell, notesInput);
    }
    const spacerCell = getCellAtColumn(row, labelCol + 2);
    if (spacerCell) {
      const target = spacerCell.querySelector('p') || spacerCell;
      target.textContent = '';
    }
    row.querySelectorAll('select[data-field="game_version"]').forEach((select) => {
      const holder = select.closest('p') || select.parentElement;
      if (holder) holder.textContent = '';
      else select.remove();
    });
  }

  function ensureVersionColumn() {
    if (!ui.table) return;
    const rows = Array.from(ui.table.querySelectorAll('tr'));
    if (!rows.length) return;
    const headerRow = rows.find((row) => row.querySelector('th')) || rows[0];
    const headerCells = headerRow ? Array.from(headerRow.querySelectorAll('th')) : [];
    if (headerCells.length) {
      const lastHeader = headerCells[headerCells.length - 1];
      if (lastHeader && !lastHeader.dataset.interruptHeader) {
        lastHeader.dataset.interruptHeader = 'true';
      }
    }
    rows.forEach((row) => {
      const existing = row.querySelector('[data-version-col="true"]');
      if (existing) {
        if (existing.tagName.toLowerCase() === 'th') {
          const holder = existing.querySelector('p') || existing;
          holder.textContent = comboT('versionLabel') || 'Ver.';
        }
        return;
      }
      const lastCell = row.lastElementChild;
      if (!lastCell) return;
      const isHeader = lastCell.tagName && lastCell.tagName.toLowerCase() === 'th';
      const newCell = document.createElement(isHeader ? 'th' : 'td');
      newCell.className = lastCell.className || '';
      newCell.dataset.versionCol = 'true';
      const p = document.createElement('p');
      p.style.fontSize = '13px';
      p.style.lineHeight = '16px';
      if (isHeader) p.textContent = comboT('versionLabel') || 'Ver.';
      newCell.appendChild(p);
      row.appendChild(newCell);
    });
  }

  function ensureOutcomeColumns() {
    if (!ui.table) return;
    const rows = Array.from(ui.table.querySelectorAll('tr'));
    if (!rows.length) return;
    const extraCols = [
      {
        field: 'opponent_state',
        header: '相手状態',
      },
      {
        field: 'side_switch',
        header: '入替',
      },
    ];

    rows.forEach((row, rowIdx) => {
      const versionCell = row.querySelector('[data-version-col="true"]');
      if (!versionCell) return;
      const isHeader = versionCell.tagName && versionCell.tagName.toLowerCase() === 'th';
      extraCols.forEach((col) => {
        let cell = row.querySelector(`[data-outcome-col="${col.field}"]`);
        if (!cell) {
          cell = document.createElement(isHeader ? 'th' : 'td');
          const prevCell = versionCell.previousElementSibling;
          cell.className = (prevCell && prevCell.className) || versionCell.className || '';
          cell.dataset.outcomeCol = col.field;
          const p = document.createElement('p');
          p.style.fontSize = '13px';
          p.style.lineHeight = '16px';
          p.innerHTML = '&nbsp;';
          cell.appendChild(p);
          row.insertBefore(cell, versionCell);
        }
        const holder = cell.querySelector('p') || cell;
        if (isHeader && rowIdx === 0) holder.textContent = col.header;
        else holder.innerHTML = '&nbsp;';
      });
    });

    const headerRow = rows.find((row) => row.querySelector('th')) || rows[0];
    const subHeaderRow = headerRow ? headerRow.nextElementSibling : null;
    if (!headerRow) return;
    const normalize = (text) =>
      String(text || '')
        .replace(/\u00a0/g, ' ')
        .replace(/\s+/g, '')
        .trim()
        .toLowerCase();
    const findColumnIndexByText = (row, texts) => {
      if (!row) return 0;
      const targets = (Array.isArray(texts) ? texts : [texts]).map((text) => normalize(text));
      let col = 1;
      for (const cell of Array.from(row.children || [])) {
        const span = Number(cell.getAttribute('colspan') || 1);
        const text = normalize(cell.textContent || '');
        if (targets.some((target) => text.includes(target))) return col;
        col += span;
      }
      return 0;
    };
    const frameAdvCol = findColumnIndexByText(headerRow, ['フレーム差', 'frameadv']);
    const safeJumpCol = findColumnIndexByText(headerRow, ['詐欺飛び', 'safejump']);
    const interruptCol = findColumnIndexByText(headerRow, ['割込', 'interrupt']);
    const okiCol = findColumnIndexByText(headerRow, ['重ね', 'meaty']);
    if (!frameAdvCol || !safeJumpCol || !interruptCol || !okiCol) return;

    const reorderRowTail = (row) => {
      if (!row) return;
      const frameCell = getCellAtColumn(row, frameAdvCol);
      if (!frameCell) return;
      const safeCell = getCellAtColumn(row, safeJumpCol);
      const interruptCell = getCellAtColumn(row, interruptCol);
      const okiCell = getCellAtColumn(row, okiCol);
      const oppCell = row.querySelector('[data-outcome-col="opponent_state"]');
      const sideCell = row.querySelector('[data-outcome-col="side_switch"]');
      const versionCell = row.querySelector('[data-version-col="true"]');
      const ordered = [oppCell, safeCell, sideCell, interruptCell, okiCell, versionCell]
        .filter((cell) => cell && cell !== frameCell && cell.parentElement === row)
        .filter((cell, idx, arr) => arr.indexOf(cell) === idx);
      if (!ordered.length) return;
      ordered.forEach((cell) => cell.remove());
      let ref = frameCell.nextSibling;
      ordered.forEach((cell) => {
        row.insertBefore(cell, ref);
        ref = cell.nextSibling;
      });
    };

    reorderRowTail(headerRow);
    reorderRowTail(subHeaderRow);
    rows.forEach((row) => {
      if (row === headerRow || row === subHeaderRow) return;
      reorderRowTail(row);
    });
  }

  function removeFirstColumn() {
    if (!ui.table) return;
    const rows = Array.from(ui.table.querySelectorAll('tr'));
    rows.forEach((row) => {
      const cell = row.querySelector('th, td');
      if (cell) cell.remove();
    });
    const colgroup = ui.table.querySelector('colgroup.combo-cols');
    if (colgroup && colgroup.firstElementChild) {
      colgroup.firstElementChild.remove();
    }
  }

  function mergeMainTableHeader() {
    if (!ui.table) return;
    const headerRow = ui.table.querySelector('tr');
    const secondRow = headerRow ? headerRow.nextElementSibling : null;
    if (!headerRow || !secondRow) return;

    const headerCells = Array.from(headerRow.querySelectorAll('th'));
    if (headerCells.length < 2) return;
    const comboCell = headerCells.find((cell) => {
      const text = normalizeComboLabel(cell.textContent || '');
      return text.includes('コンボ') || text.includes('combo');
    });
    if (!comboCell) return;

    let colIndex = 1;
    const headerPositions = headerCells.map((cell) => {
      const start = colIndex;
      const span = Number(cell.getAttribute('colspan') || 1);
      colIndex += span;
      return { cell, start, span };
    });

    const comboPos = headerPositions.find((pos) => pos.cell === comboCell);
    if (!comboPos) return;
    const spacerPos = headerPositions.find((pos) => pos.start === comboPos.start + comboPos.span);
    const isHeaderSpacer = spacerPos && !spacerPos.cell.textContent.replace(/\u00a0/g, '').trim();

    comboCell.setAttribute('rowspan', '2');
    if (isHeaderSpacer) {
      comboCell.setAttribute('colspan', String(comboPos.span + spacerPos.span));
      spacerPos.cell.remove();
    } else {
      comboCell.removeAttribute('colspan');
    }

    const secondCells = Array.from(secondRow.querySelectorAll('td'));
    let secondCol = 1;
    const toRemove = [];
    secondCells.forEach((cell) => {
      const start = secondCol;
      const span = Number(cell.getAttribute('colspan') || 1);
      const end = start + span - 1;
      secondCol += span;
      if (start >= comboPos.start && end <= comboPos.start + (Number(comboCell.getAttribute('colspan') || comboPos.span) - 1)) {
        toRemove.push(cell);
      }
    });
    toRemove.forEach((cell) => cell.remove());
  }

  function mergeTrailingHeaderRowspan() {
    if (!ui.table) return;
    const headerRow = ui.table.querySelector('tr');
    const secondRow = headerRow ? headerRow.nextElementSibling : null;
    if (!headerRow || !secondRow) return;

    const normalized = (text) =>
      String(text || '')
        .replace(/\u00a0/g, ' ')
        .replace(/\s+/g, '')
        .trim()
        .toLowerCase();

    const isTargetHeader = (text) => {
      const clean = normalized(text);
      if (!clean) return false;
      if (clean.includes('割込') || clean.includes('interrupt')) return true;
      if (clean.includes('詐欺飛び') || clean.includes('safejump')) return true;
      if (clean.includes('重ね') || clean.includes('meaty')) return true;
      if (clean.includes('dゲージ効率') || clean.includes('driveeff')) return true;
      if ((clean.includes('運び') && clean.includes('ヒット')) || clean.includes('carryhit')) return true;
      if ((clean.includes('コンボ後距離') && clean.includes('ヒット')) || clean.includes('enddisthit')) return true;
      if ((clean.includes('フレーム差') && clean.includes('ヒット')) || clean.includes('frameadvhit')) return true;
      if (clean.includes('相手状態') || clean.includes('oppstate') || clean.includes('opponentstate')) return true;
      if (clean.includes('入替') || clean.includes('sideswitch')) return true;
      if (clean === 'ver' || clean === 'ver.' || clean.includes('ver')) return true;
      return false;
    };

    const headers = Array.from(headerRow.querySelectorAll('th'));
    const targets = headers.filter((cell) => isTargetHeader(cell.textContent));
    if (!targets.length) return;

    const { cellPositions } = buildCellMatrixFromRows([headerRow, secondRow], { table: ui.table });
    const row2Map = new Map();
    Array.from(secondRow.querySelectorAll('td')).forEach((cell) => {
      const pos = cellPositions.get(cell);
      if (!pos) return;
      for (let c = pos.col; c < pos.col + pos.colspan; c += 1) {
        row2Map.set(c, cell);
      }
    });

    const removed = new Set();
    targets.forEach((cell) => {
      if (cell.getAttribute('rowspan') !== '2') {
        cell.setAttribute('rowspan', '2');
      }
      const pos = cellPositions.get(cell);
      if (!pos) return;
      for (let c = pos.col; c < pos.col + pos.colspan; c += 1) {
        const subCell = row2Map.get(c);
        if (!subCell || removed.has(subCell)) continue;
        if (!normalized(subCell.textContent)) {
          subCell.remove();
          removed.add(subCell);
        }
      }
    });

    const { cellPositions: updatedPositions } = buildCellMatrixFromRows([headerRow, secondRow], {
      table: ui.table,
    });
    const rowspanCols = new Set();
    Array.from(headerRow.children).forEach((cell) => {
      const span = Number(cell.getAttribute('rowspan') || 1);
      if (span < 2) return;
      const pos = updatedPositions.get(cell);
      if (!pos) return;
      for (let c = pos.col; c < pos.col + pos.colspan; c += 1) {
        rowspanCols.add(c);
      }
    });
    if (rowspanCols.size) {
      Array.from(secondRow.children).forEach((cell) => {
        const pos = updatedPositions.get(cell);
        if (!pos) return;
        let overlaps = false;
        for (let c = pos.col; c < pos.col + pos.colspan; c += 1) {
          if (rowspanCols.has(c)) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) {
          cell.remove();
        }
      });
    }
  }

  function applyComboColumnWidths() {
    if (!ui.table || !ui.comboView) return;
    const rows = Array.from(ui.table.querySelectorAll('tr'));
    if (!rows.length) return;
    const scrollWrap = qs('comboTableScroll');
    const fieldColumnIndex = (field) => {
      if (!field) return null;
      const el = ui.table.querySelector(`[data-field="${field}"]`);
      if (!el) return null;
      const cell = el.closest('td,th');
      if (!cell) return null;
      return getCellColumnIndex(cell);
    };

    const totalCols = rows.reduce((maxCols, row) => {
      const cells = Array.from(row.children).filter((el) => el.tagName === 'TD' || el.tagName === 'TH');
      const count = cells.reduce((sum, cell) => sum + Number(cell.getAttribute('colspan') || 1), 0);
      return Math.max(maxCols, count);
    }, 0);

    let colgroup = ui.table.querySelector('colgroup.combo-cols');
    if (!colgroup) {
      colgroup = document.createElement('colgroup');
      colgroup.className = 'combo-cols';
      ui.table.insertBefore(colgroup, ui.table.firstChild);
    }
    while (colgroup.children.length < totalCols) {
      colgroup.appendChild(document.createElement('col'));
    }
    while (colgroup.children.length > totalCols) {
      colgroup.removeChild(colgroup.lastChild);
    }

    const baseWidth =
      parseFloat(getComputedStyle(ui.comboView).getPropertyValue('--combo-col-size')) || 78;
    const widths = {};
    let commandCol = fieldColumnIndex('command');

    const hiddenCols = enforceForcedHiddenColumns(new Set(state.hiddenColumns || []));
    if (state.runtimeHiddenColumns && typeof state.runtimeHiddenColumns.forEach === 'function') {
      state.runtimeHiddenColumns.forEach((colIndex) => {
        if (Number.isFinite(colIndex) && colIndex > 2) hiddenCols.add(colIndex);
      });
    }
    hiddenCols.delete(1);
    hiddenCols.delete(2);

    if (!commandCol) {
      const commandRow = rows.find((row) => getRowLabel(row) === 'command');
      if (commandRow) {
        const cells = Array.from(commandRow.querySelectorAll('td'));
        const labelIndex = findLabelCellIndex(commandRow, ['コマンド', 'command']);
        if (labelIndex >= 0) {
          let colPos = 1;
          cells.forEach((cell, idx) => {
            const span = Number(cell.getAttribute('colspan') || 1);
            if (idx === labelIndex + 1) {
              commandCol = colPos;
            }
            colPos += span;
          });
        }
      }
    }

    if (commandCol) widths[commandCol] = 440;

    Object.entries(COMBO_FIELD_WIDTHS).forEach(([field, width]) => {
      const colIndex = fieldColumnIndex(field);
      if (colIndex) widths[colIndex] = width;
    });

    const versionCol = fieldColumnIndex('game_version');
    if (versionCol) widths[versionCol] = 100;
    hiddenCols.forEach((colIndex) => {
      if (colIndex) widths[colIndex] = 0;
    });

    // Keep command column width stable. Auto-expanding to fill viewport can
    // drift when scrollbar presence changes during async hydration/rendering.

    let tableWidthPx = 0;
    Array.from(colgroup.children).forEach((col, idx) => {
      const colIndex = idx + 1;
      const width = widths[colIndex] ?? baseWidth;
      tableWidthPx += width;
      col.style.width = `${width}px`;
      col.style.minWidth = `${width}px`;
      col.style.maxWidth = `${width}px`;
    });
    const lockedTableWidth = Math.max(1, Math.round(tableWidthPx));
    const commandWidthPx = Math.max(1, Math.round(widths[commandCol] || 440));
    // Keep table width pinned to calculated colgroup widths even when
    // stylesheet rules use `!important` sizing (e.g. max-content/min-width).
    ui.table.style.setProperty('width', `${lockedTableWidth}px`, 'important');
    ui.table.style.setProperty('min-width', `${lockedTableWidth}px`, 'important');
    ui.table.style.setProperty('max-width', `${lockedTableWidth}px`, 'important');
    ui.table.style.setProperty('--combo-command-col-width', `${commandWidthPx}px`);
    // Hard-lock the command/frame column cell width as well so long frame meter
    // content cannot visually expand into condition columns.
    forceColumnWidthByField(rows, 'command', commandWidthPx);

    updateComboStickyOffsets();
    applyComboStickyColumns(ui.table);
    ensureComboHeaderTable();
  }

  function scheduleComboLayoutStabilize() {
    if (!ui.table || !ui.comboView) return;
    if (comboLayoutStabilizeTimer != null) {
      window.clearTimeout(comboLayoutStabilizeTimer);
      comboLayoutStabilizeTimer = null;
    }
    comboLayoutStabilizeTimer = window.setTimeout(() => {
      comboLayoutStabilizeTimer = null;
      window.requestAnimationFrame(() => {
        if (!ui.table || !ui.comboView) return;
        applyComboColumnWidths();
      });
    }, 0);
  }

  function updateComboStickyOffsets() {
    if (!ui.table) return;
    const rows = ui.table.rows;
    if (!rows || rows.length < 2) return;
    const headerRow = rows[0];
    const subHeaderRow = rows[1];
    const firstCell = headerRow && headerRow.cells ? headerRow.cells[0] : null;
    const headerRect = headerRow ? headerRow.getBoundingClientRect() : null;
    const subHeaderRect = subHeaderRow ? subHeaderRow.getBoundingClientRect() : null;
    const headerHeight = headerRect ? headerRect.height : (headerRow ? headerRow.offsetHeight || 0 : 0);
    // getBoundingClientRect().height already includes borders — do not add borderBottom again.
    // Adding it caused a feedback loop: each call inflated the measured height by one border width.
    const headerTop = Math.max(headerHeight, 25);
    const subHeaderHeight = subHeaderRect ? subHeaderRect.height : (subHeaderRow ? subHeaderRow.offsetHeight || 0 : 0);
    const safeHeaderHeight = Math.ceil(headerTop);
    const safeSubHeight = Math.ceil(Math.max(subHeaderHeight, 25));
    ui.table.style.setProperty('--combo-header-row-height', `${safeHeaderHeight}px`);
    ui.table.style.setProperty('--combo-subheader-row-height', `${safeSubHeight}px`);
    if (headerRow) {
      headerRow.style.height = `${safeHeaderHeight}px`;
      headerRow.style.minHeight = `${safeHeaderHeight}px`;
    }
    if (subHeaderRow) {
      subHeaderRow.style.height = `${safeSubHeight}px`;
      subHeaderRow.style.minHeight = `${safeSubHeight}px`;
    }
    const secondCell = headerRow && headerRow.cells ? headerRow.cells[1] : null;
    const firstWidth = firstCell
      ? firstCell.getBoundingClientRect().width || firstCell.offsetWidth || 0
      : 0;
    const secondWidth = secondCell
      ? secondCell.getBoundingClientRect().width || secondCell.offsetWidth || 0
      : 0;
    ui.table.style.setProperty('--combo-sticky-col1-width', `${Math.ceil(firstWidth || 0)}px`);
    ui.table.style.setProperty('--combo-sticky-col2-width', `${Math.ceil(secondWidth || 0)}px`);
  }

  function getFreezeColumnIndex() {
    if (!ui.table) return 3;
    const fieldColumnIndex = (field) => {
      if (!field) return null;
      const el = ui.table.querySelector(`[data-field="${field}"]`);
      if (!el) return null;
      const cell = el.closest('td,th');
      if (!cell) return null;
      return getCellColumnIndex(cell);
    };
    const buttonsCol = fieldColumnIndex('buttons');
    return Math.max(buttonsCol || 0, 2);
  }

  function applyComboStickyColumns(tableEl) {
    const table = tableEl || ui.table;
    if (!table) return;
    const rows = Array.from(table.rows || []);
    if (!rows.length) return;

    const freezeCol = getFreezeColumnIndex();
    const bodyStickyAllowed = (table !== ui.table)
      || getPerfRowCount() <= STICKY_BODY_DISABLE_THRESHOLD;
    const { cellPositions, colWidthsPx } = buildCellMatrixFromRows(rows, { skipHidden: false, table });
    const colgroup = table.querySelector('colgroup.combo-cols');
    const colWidths = [];
    if (colgroup) {
      Array.from(colgroup.children).forEach((col, idx) => {
        const width =
          Number.parseFloat(col.style.width) ||
          colWidthsPx[idx + 1] ||
          col.getBoundingClientRect().width ||
          col.offsetWidth ||
          0;
        colWidths[idx + 1] = Math.ceil(width);
      });
    }

    const leftOffsets = [];
    let offset = 0;
    for (let i = 1; i <= freezeCol; i += 1) {
      leftOffsets[i] = offset;
      offset += colWidths[i] || 0;
    }
    const headerTop = `${Math.ceil(parseFloat(getComputedStyle(table).getPropertyValue('--combo-header-row-height')) || 25)}px`;

    rows.forEach((row, rowIdx) => {
      const cells = Array.from(row.children).filter((el) => el.tagName === 'TD' || el.tagName === 'TH');
      cells.forEach((cell) => {
        const pos = cellPositions.get(cell);
        const colIndex = pos ? pos.col : null;
        const isBodyRow = rowIdx > 1;
        const alwaysStickyCoreCol = !!(colIndex && colIndex <= 2);
        if (rowIdx === 0 || rowIdx === 1) {
          cell.style.position = 'sticky';
          cell.style.top = rowIdx === 0 ? '0px' : headerTop;
          cell.style.zIndex = rowIdx === 0 ? '12' : '11';
        }
        const shouldSticky = !!(
          colIndex
          && colIndex <= freezeCol
          && (!isBodyRow || alwaysStickyCoreCol || bodyStickyAllowed)
        );
        if (shouldSticky) {
          cell.classList.add('combo-sticky-col');
          cell.style.left = `${leftOffsets[colIndex] || 0}px`;
          cell.style.position = 'sticky';
          if (rowIdx === 0) {
            cell.style.zIndex = '30';
          } else if (rowIdx === 1) {
            cell.style.zIndex = '25';
          } else {
            cell.style.zIndex = '10';
          }
        } else {
          cell.classList.remove('combo-sticky-col');
          if (cell.style.position === 'sticky') cell.style.position = '';
          if (cell.style.left) cell.style.left = '';
          if (cell.style.zIndex) cell.style.zIndex = '';
        }
      });
    });
  }

  function ensureComboTableSections() {
    if (!ui.table) return;
    const rows = Array.from(ui.table.querySelectorAll('tr'));
    if (rows.length < 2) return;
    const headerRows = rows.slice(0, 2);
    const remainingRows = rows.slice(2);

    let thead = ui.table.querySelector('thead');
    let tbody = ui.table.querySelector('tbody');
    if (!thead) {
      thead = document.createElement('thead');
      ui.table.insertBefore(thead, ui.table.firstChild);
    }
    if (!tbody) {
      tbody = document.createElement('tbody');
      ui.table.appendChild(tbody);
    }

    headerRows.forEach((row) => {
      if (row.parentElement !== thead) {
        thead.appendChild(row);
      }
    });
    headerRows.forEach((row) => {
      Array.from(row.children).forEach((cell) => {
        if (cell.tagName && cell.tagName.toLowerCase() === 'td') {
          const th = document.createElement('th');
          th.className = cell.className;
          Array.from(cell.attributes).forEach((attr) => {
            if (attr.name === 'class') return;
            th.setAttribute(attr.name, attr.value);
          });
          th.innerHTML = cell.innerHTML;
          cell.replaceWith(th);
        }
      });
    });
    remainingRows.forEach((row) => {
      if (row.parentElement !== tbody) {
        tbody.appendChild(row);
      }
    });
  }

  function ensureComboHeaderTable() {
    if (!ui.comboView || !ui.table) return;
    if (!USE_CLONED_COMBO_HEADER) {
      const existingWrap = qs('comboTableHeaderWrap');
      if (existingWrap) existingWrap.style.display = 'none';
      return;
    }
    const scrollWrap = qs('comboTableScroll');
    if (!scrollWrap) return;
    let headerWrap = qs('comboTableHeaderWrap');
    if (!headerWrap) {
      headerWrap = document.createElement('div');
      headerWrap.id = 'comboTableHeaderWrap';
      ui.comboView.appendChild(headerWrap);
    }
    let headerTable = qs('comboTableHeader');
    if (!headerTable) {
      headerTable = document.createElement('table');
      headerTable.id = 'comboTableHeader';
      headerWrap.appendChild(headerTable);
    }
    ui.headerWrap = headerWrap;
    ui.headerTable = headerTable;
    syncComboHeaderTable();
    if (scrollWrap.dataset.headerSync !== 'true') {
      scrollWrap.addEventListener('scroll', () => {
        if (ui.headerWrap) ui.headerWrap.scrollLeft = scrollWrap.scrollLeft;
      });
      scrollWrap.dataset.headerSync = 'true';
    }
  }

  function syncComboHeaderTable() {
    if (!USE_CLONED_COMBO_HEADER) return;
    if (!ui.table || !ui.headerWrap || !ui.headerTable) return;
    const scrollWrap = qs('comboTableScroll');
    if (!scrollWrap) return;
    const thead = ui.table.tHead || ui.table.querySelector('thead');
    let headerRows = thead ? Array.from(thead.rows) : Array.from(ui.table.rows).slice(0, 2);
    if (headerRows.length < 2) {
      const fallbackRows = Array.from(ui.table.rows).slice(0, 2);
      if (fallbackRows.length >= 2) headerRows = fallbackRows;
    }
    if (!headerRows.length) return;

    ui.headerTable.innerHTML = '';
    const sourceColgroup = ui.table.querySelector('colgroup.combo-cols');
    if (sourceColgroup) {
      ui.headerTable.appendChild(sourceColgroup.cloneNode(true));
    }

    const headerThead = document.createElement('thead');
    headerRows.forEach((row) => {
      headerThead.appendChild(row.cloneNode(true));
    });
    ui.headerTable.appendChild(headerThead);
    if (headerThead.rows.length >= 2) {
      const second = headerThead.rows[1];
      second.style.display = 'table-row';
      second.style.visibility = 'visible';
      second.style.opacity = '1';
    }
    if (headerThead.rows.length >= 2) {
      const second = headerThead.rows[1];
      second.style.display = 'table-row';
      second.style.visibility = 'visible';
      second.style.opacity = '1';
    }
    cacheHeaderBaseSpans(ui.table);
    cacheHeaderBaseLabels(ui.table);
    syncHeaderBaseSpans(ui.table, ui.headerTable);
    ui.headerTable.style.width = `${ui.table.offsetWidth}px`;

    const left = Number.parseFloat(scrollWrap.style.left) || scrollWrap.offsetLeft || 0;
    const top = Number.parseFloat(scrollWrap.style.top) || scrollWrap.offsetTop || 0;
    ui.headerWrap.style.left = `${left}px`;
    ui.headerWrap.style.top = `${top}px`;
    ui.headerWrap.style.width = `${scrollWrap.clientWidth}px`;

    const measuredHeaderHeight = headerRows.reduce((sum, row) => {
      const rect = row.getBoundingClientRect();
      return sum + (rect.height || row.offsetHeight || 0);
    }, 0);
    const tableStyles = window.getComputedStyle(ui.table);
    const cssHeaderRow = Number.parseFloat(tableStyles.getPropertyValue('--combo-header-row-height')) || 25;
    const cssSubheaderRow = Number.parseFloat(tableStyles.getPropertyValue('--combo-subheader-row-height')) || 25;
    const fallbackHeaderHeight = Math.max(24, cssHeaderRow) + Math.max(22, cssSubheaderRow);
    const headerHeight = Math.ceil(fallbackHeaderHeight);
    ui.headerWrap.style.height = `${headerHeight}px`;
    ui.headerWrap.scrollLeft = scrollWrap.scrollLeft;

    bindComboHeaderSort();
    applyComboStickyColumns(ui.headerTable);
    updateSortIndicators();
    applyComboHeaderTranslations(ui.headerTable, getComboLang());
    applyHiddenColumns();
    applyComboVerticalSeparators();
    refreshSelectedHeaderColumns();
  }

  function bindComboHeaderSort() {
    if (!ui.headerTable || ui.headerTable.dataset.sortBound === 'true') return;
    ui.headerTable.addEventListener('click', (ev) => {
      const cell = ev.target.closest('.combo-sortable');
      if (!cell) return;
      ev.preventDefault();
      ev.stopPropagation();
      handleColumnSelectionRequest(cell, ev);
    });
    ui.headerTable.dataset.sortBound = 'true';
    bindComboHeaderContextMenu(ui.headerTable);
  }

  function collectHiddenColumns(table) {
    const hidden = new Set();
    if (!table) return hidden;
    const thead = table.tHead || table.querySelector('thead');
    const rows = thead ? Array.from(thead.rows || []) : Array.from(table.rows || []).slice(0, 2);
    const { cellPositions } = buildCellMatrixFromRows(rows, { table });
    rows.forEach((row) => {
      Array.from(row.children || []).forEach((cell) => {
        if (!cell.classList || !cell.classList.contains('combo-hidden-col')) return;
        const pos = cellPositions.get(cell);
        if (!pos) return;
        for (let c = pos.col; c < pos.col + pos.colspan; c += 1) {
          if (Number.isFinite(c) && c > 0) hidden.add(c);
        }
      });
    });
    return hidden;
  }

  function normalizeHeaderLabel(text) {
    return String(text || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function applyHiddenColumns() {
    let normalizedStickyHidden = false;
    if (state.hiddenColumns && typeof state.hiddenColumns.delete === 'function') {
      const had1 = state.hiddenColumns.delete(1);
      const had2 = state.hiddenColumns.delete(2);
      if (had1 || had2) normalizedStickyHidden = true;
    }
    if (state.customHiddenColumns && typeof state.customHiddenColumns.delete === 'function') {
      state.customHiddenColumns.delete(1);
      state.customHiddenColumns.delete(2);
    }
    if (normalizedStickyHidden) {
      state.columnPreset = 'custom';
      saveUiPrefs();
    }
    const hiddenCols = enforceForcedHiddenColumns(new Set(state.hiddenColumns || []));
    const fieldMap = getFieldColumnMap();
    if (!isAkiPoisonDotToggleSupported() && fieldMap && fieldMap.size) {
      AKI_POISON_VARIANT_FIELDS.forEach((field) => {
        const colIndex = Number(fieldMap.get(field) || 0);
        if (colIndex > 0) hiddenCols.add(colIndex);
      });
    }
    const compact = isCompactColumnMode();
    const tables = [ui.table, ui.headerTable].filter(Boolean);
    let runtimeHiddenCols = enforceForcedHiddenColumns(new Set(hiddenCols));
    runtimeHiddenCols.delete(1);
    runtimeHiddenCols.delete(2);
    tables.forEach((table) => {
      cacheHeaderBaseSpans(table);
      cacheHeaderBaseLabels(table);
      resetHeaderSpans(table);
      updateHeaderGroupSpans(table, runtimeHiddenCols);
      const effectiveHiddenCols = enforceForcedHiddenColumns(new Set(runtimeHiddenCols));
      effectiveHiddenCols.delete(1);
      effectiveHiddenCols.delete(2);
      applyHiddenColumnsToColgroup(table, effectiveHiddenCols, compact);

      const rows = Array.from(table.rows || []);
      const thead = table.tHead || table.querySelector('thead');
      const headerRows = thead ? new Set(Array.from(thead.rows || [])) : new Set();
      const { cellPositions } = buildCellMatrixFromRows(rows, { table });
      rows.forEach((row) => {
        if (headerRows.has(row)) return;
        Array.from(row.children || []).forEach((cell) => {
          const pos = cellPositions.get(cell);
          if (!pos) return;
          let hideCell = true;
          for (let c = pos.col; c < pos.col + pos.colspan; c += 1) {
            if (!effectiveHiddenCols.has(c)) {
              hideCell = false;
              break;
            }
          }
          cell.classList.toggle('combo-hidden-col', hideCell);
          if (cell.style.display === 'none') cell.style.display = '';
        });
      });

      if (table === ui.table) {
        runtimeHiddenCols = new Set(effectiveHiddenCols);
      }

      syncLeadingHeaderCellWidth(table);
    });
    applyComboStickyColumns(ui.table);
    if (ui.headerTable) applyComboStickyColumns(ui.headerTable);
    state.runtimeHiddenColumns = new Set(runtimeHiddenCols);
    applyComboVerticalSeparators();
  }

  function applyHiddenColumnsToColgroup(table, hiddenCols, compact) {
    if (!table) return;
    const colgroup = table.querySelector('colgroup.combo-cols');
    if (!colgroup) return;
    void compact;
    const baseWidth =
      parseFloat(getComputedStyle(ui.comboView || table).getPropertyValue('--combo-col-size')) || 78;
    const resolvedHidden = enforceForcedHiddenColumns(new Set(hiddenCols || []));
    resolvedHidden.delete(1);
    resolvedHidden.delete(2);
    const resolveFieldColumnIndex = (field) => {
      if (!field) return null;
      const el = table.querySelector(`[data-field="${field}"]`);
      if (!el) return null;
      const cell = el.closest('td,th');
      if (!cell) return null;
      return getCellColumnIndex(cell);
    };
    const desired = {};
    Object.entries(COMBO_FIELD_WIDTHS).forEach(([field, width]) => {
      const colIndex = resolveFieldColumnIndex(field);
      if (colIndex) desired[colIndex] = width;
    });
    const commandCol = resolveFieldColumnIndex('command');
    if (commandCol) desired[commandCol] = 440;
    const versionCol = resolveFieldColumnIndex('game_version');
    if (versionCol) desired[versionCol] = 100;
    const sourceCols = (table !== ui.table && ui.table)
      ? Array.from((ui.table.querySelector('colgroup.combo-cols') || {}).children || [])
      : null;

    const getBaselineWidth = (colIndex) => {
      if (sourceCols && sourceCols[colIndex - 1]) {
        const sourceWidth = Number.parseFloat(sourceCols[colIndex - 1].style.width || '');
        if (Number.isFinite(sourceWidth) && sourceWidth >= 0) return sourceWidth;
      }
      return desired[colIndex] ?? baseWidth;
    };

    Array.from(colgroup.children).forEach((col, idx) => {
      const colIndex = idx + 1;
      const hidden = colIndex > 2 && resolvedHidden.has(colIndex);
      const targetWidth = hidden ? 0 : getBaselineWidth(colIndex);
      col.style.width = `${targetWidth}px`;
      col.style.minWidth = `${targetWidth}px`;
      col.style.maxWidth = `${targetWidth}px`;
      if (col.style.display === 'none') col.style.display = '';
    });
  }

  function syncLeadingHeaderCellWidth(table) {
    if (!table) return;
    const thead = table.tHead || table.querySelector('thead');
    if (!thead || !thead.rows.length) return;
    const row1 = thead.rows[0];
    if (!row1 || !row1.cells || !row1.cells.length) return;
    const firstCell = row1.cells[0];
    if (!firstCell) return;
    const colgroup = table.querySelector('colgroup.combo-cols');
    if (!colgroup) return;
    const cols = Array.from(colgroup.children || []);
    if (!cols.length) return;
    const span = Math.max(
      1,
      Number.parseInt(firstCell.getAttribute('colspan') || '', 10)
      || Number.parseInt(firstCell.dataset.baseColspan || '', 10)
      || 1,
    );
    let targetWidth = 0;
    for (let i = 0; i < span; i += 1) {
      const col = cols[i];
      if (!col) break;
      const colWidth =
        Number.parseFloat(col.style.width || '')
        || Number.parseFloat(col.style.minWidth || '')
        || Number.parseFloat(col.style.maxWidth || '')
        || col.getBoundingClientRect().width
        || col.offsetWidth
        || 0;
      targetWidth += colWidth;
    }
    if (!(targetWidth > 0)) return;
    const widthPx = `${Math.round(targetWidth)}px`;
    firstCell.style.width = widthPx;
    firstCell.style.minWidth = widthPx;
    firstCell.style.maxWidth = widthPx;
  }

  function updateHeaderGroupSpans(table, hiddenColsOverride = null) {
    if (!table) return;
    const thead = table.tHead || table.querySelector('thead');
    if (!thead || !thead.rows.length) return;
    const row1 = thead.rows[0];
    const row2 = thead.rows[1] || null;
    if (!row1) return;
    const headerRows = row2 ? [row1, row2] : [row1];
    const { cellPositions } = buildCellMatrixFromRows(headerRows, { table });
    const hiddenCols = enforceForcedHiddenColumns(
      hiddenColsOverride instanceof Set
        ? new Set(hiddenColsOverride)
        : new Set(state.hiddenColumns || []),
    );
    hiddenCols.delete(1);
    hiddenCols.delete(2);
    Array.from(row1.cells).forEach((cell) => {
      const pos = cellPositions.get(cell);
      if (!pos) return;
      if (!cell.dataset.baseColspan) {
        cell.dataset.baseColspan = String(pos.colspan || 1);
      }
      if (!cell.dataset.baseColStart) {
        cell.dataset.baseColStart = String(pos.col || 1);
      }
      const baseCol = Number.parseInt(cell.dataset.baseColStart, 10) || pos.col || 1;
      const baseSpan = Number.parseInt(cell.dataset.baseColspan, 10) || pos.colspan || 1;
      let visibleCount = 0;
      for (let c = baseCol; c < baseCol + baseSpan; c += 1) {
        if (!hiddenCols.has(c)) visibleCount += 1;
      }
      if (visibleCount <= 0) {
        cell.classList.add('combo-hidden-col');
        if (cell.style.display === 'none') cell.style.display = '';
      } else {
        cell.classList.remove('combo-hidden-col');
        if (cell.style.display === 'none') cell.style.display = '';
      }
    });

    if (!row2) return;
    const row2Rows = [row1, row2];
    const { cellPositions: row2Positions } = buildCellMatrixFromRows(row2Rows, { table });
    Array.from(row2.cells).forEach((cell) => {
      const pos = row2Positions.get(cell);
      if (!pos) return;
      if (!cell.dataset.baseColspan) {
        cell.dataset.baseColspan = String(pos.colspan || 1);
      }
      if (!cell.dataset.baseColStart) {
        cell.dataset.baseColStart = String(pos.col || 1);
      }
      const baseCol = Number.parseInt(cell.dataset.baseColStart, 10) || pos.col || 1;
      const baseSpan = Number.parseInt(cell.dataset.baseColspan, 10) || pos.colspan || 1;
      let visibleCount = 0;
      for (let c = baseCol; c < baseCol + baseSpan; c += 1) {
        if (!hiddenCols.has(c)) visibleCount += 1;
      }
      if (visibleCount <= 0) {
        cell.classList.add('combo-hidden-col');
        if (cell.style.display === 'none') cell.style.display = '';
      } else {
        cell.classList.remove('combo-hidden-col');
        if (cell.style.display === 'none') cell.style.display = '';
      }
    });
  }

  function cacheHeaderBaseSpans(table, force = false) {
    if (!table) return;
    const thead = table.tHead || table.querySelector('thead');
    if (!thead || !thead.rows.length) return;
    const row1 = thead.rows[0];
    const row2 = thead.rows[1] || null;
    if (!row1) return;
    const headerRows = row2 ? [row1, row2] : [row1];
    const { cellPositions } = buildCellMatrixFromRows(headerRows, { table });
    Array.from(row1.cells).forEach((cell) => {
      const pos = cellPositions.get(cell);
      if (!pos) return;
      if (force || !cell.dataset.baseColspan) {
        cell.dataset.baseColspan = String(pos.colspan || 1);
      }
      if (force || !cell.dataset.baseColStart) {
        cell.dataset.baseColStart = String(pos.col || 1);
      }
      if (force || !cell.dataset.baseRowspan) {
        cell.dataset.baseRowspan = String(cell.rowSpan || 1);
      }
    });
  }

  function cacheHeaderBaseLabels(table, force = false) {
    if (!table) return;
    const thead = table.tHead || table.querySelector('thead');
    if (!thead || !thead.rows.length) return;
    const row1 = thead.rows[0];
    const row2 = thead.rows[1] || null;
    if (!row2) return;
    const headerRows = [row1, row2];
    const { cellPositions } = buildCellMatrixFromRows(headerRows, { table });
    Array.from(row2.cells).forEach((cell) => {
      if (force || !cell.dataset.baseLabel) {
        cell.dataset.baseLabel = normalizeHeaderLabel(cell.textContent || '');
      }
      if (force || !cell.dataset.baseGroup) {
        let groupLabel = '';
        const pos = cellPositions.get(cell);
        if (pos && row1) {
          const groupCell = Array.from(row1.cells).find((headerCell) => {
            const hpos = cellPositions.get(headerCell);
            if (!hpos) return false;
            return pos.col >= hpos.col && pos.col <= hpos.col + hpos.colspan - 1;
          });
          if (groupCell) groupLabel = normalizeHeaderLabel(groupCell.textContent || '');
        }
        cell.dataset.baseGroup = groupLabel;
      }
      if (force || !cell.dataset.baseColStart) {
        const pos = cellPositions.get(cell);
        if (pos) {
          cell.dataset.baseColStart = String(pos.col || 1);
          cell.dataset.baseColspan = String(pos.colspan || 1);
        }
      }
    });
  }

  function resetHeaderSpans(table) {
    if (!table) return;
    const thead = table.tHead || table.querySelector('thead');
    if (!thead || !thead.rows.length) return;
    const row1 = thead.rows[0];
    const row2 = thead.rows[1] || null;
    if (!row1) return;
    Array.from(row1.cells).forEach((cell) => {
      if (cell.dataset.baseColspan) {
        cell.setAttribute('colspan', cell.dataset.baseColspan);
      }
      if (cell.dataset.baseRowspan) {
        cell.setAttribute('rowspan', cell.dataset.baseRowspan);
      }
      cell.classList.remove('combo-hidden-col');
      if (cell.style.display === 'none') cell.style.display = '';
    });
    if (!row2) return;
    Array.from(row2.cells).forEach((cell) => {
      if (cell.dataset.baseColspan) {
        cell.setAttribute('colspan', cell.dataset.baseColspan);
      }
      cell.classList.remove('combo-hidden-col');
      if (cell.style.display === 'none') cell.style.display = '';
    });
  }

  function syncHeaderBaseSpans(sourceTable, targetTable) {
    if (!sourceTable || !targetTable) return;
    const sourceHead = sourceTable.tHead || sourceTable.querySelector('thead');
    const targetHead = targetTable.tHead || targetTable.querySelector('thead');
    if (!sourceHead || !targetHead) return;
    const sourceRow = sourceHead.rows[0];
    const targetRow = targetHead.rows[0];
    if (!sourceRow || !targetRow) return;
    const sourceCells = Array.from(sourceRow.cells);
    const targetCells = Array.from(targetRow.cells);
    sourceCells.forEach((cell, idx) => {
      const target = targetCells[idx];
      if (!target) return;
      if (cell.dataset.baseColspan) target.dataset.baseColspan = cell.dataset.baseColspan;
      if (cell.dataset.baseColStart) target.dataset.baseColStart = cell.dataset.baseColStart;
    });
    const sourceRow2 = sourceHead.rows[1] || null;
    const targetRow2 = targetHead.rows[1] || null;
    if (!sourceRow2 || !targetRow2) return;
    const sourceCells2 = Array.from(sourceRow2.cells);
    const targetCells2 = Array.from(targetRow2.cells);
    sourceCells2.forEach((cell, idx) => {
      const target = targetCells2[idx];
      if (!target) return;
      if (cell.dataset.baseLabel) target.dataset.baseLabel = cell.dataset.baseLabel;
      if (cell.dataset.baseGroup) target.dataset.baseGroup = cell.dataset.baseGroup;
      if (cell.dataset.baseColStart) target.dataset.baseColStart = cell.dataset.baseColStart;
      if (cell.dataset.baseColspan) target.dataset.baseColspan = cell.dataset.baseColspan;
    });
  }

  function getFieldColumnMap() {
    const map = new Map();
    const firstGroup = state.groups && state.groups[0];
    if (!firstGroup || !firstGroup.inputs) return map;
    Object.entries(firstGroup.inputs).forEach(([field, input]) => {
      if (!input) return;
      const cell = input.closest('td,th');
      if (!cell) return;
      const colIndex = getCellColumnIndex(cell);
      if (!colIndex) return;
      map.set(field, colIndex);
    });
    return map;
  }

  function getAlwaysHiddenFields() {
    const fields = new Set(ALWAYS_HIDDEN_FIELDS);
    if (!isAkiPoisonDotToggleSupported()) {
      AKI_POISON_VARIANT_FIELDS.forEach((field) => fields.add(field));
    }
    return fields;
  }

  function getForcedHiddenColumns(fieldMapOverride = null) {
    const fieldMap = fieldMapOverride || getFieldColumnMap();
    const cols = new Set();
    getAlwaysHiddenFields().forEach((field) => {
      const colIndex = Number(fieldMap.get(field) || 0);
      if (colIndex > 0) cols.add(colIndex);
    });
    return cols;
  }

  function enforceForcedHiddenColumns(hiddenSet, fieldMapOverride = null) {
    const next = hiddenSet instanceof Set ? new Set(hiddenSet) : new Set(hiddenSet || []);
    const forced = getForcedHiddenColumns(fieldMapOverride);
    forced.forEach((colIndex) => next.add(colIndex));
    return next;
  }

  function getComboSeparatorColumns() {
    const fieldMap = getFieldColumnMap();
    const boundaryFields = [
      'special_condition',
      'damage_poison_punish_ca',
      'd_pc',
      'drive_delta_opponent',
      'drive_efficiency',
      'sa_delta_opponent',
    ];
    const boundaryCols = new Set();
    boundaryFields.forEach((field) => {
      const col = Number(fieldMap.get(field) || 0);
      if (col > 0) boundaryCols.add(col);
    });
    const tailCols = new Set();
    const tailStart = FIELD_ORDER.indexOf('sa_delta_opponent');
    if (tailStart >= 0) {
      for (let i = tailStart; i < FIELD_ORDER.length; i += 1) {
        const col = Number(fieldMap.get(FIELD_ORDER[i]) || 0);
        if (col > 0) {
          boundaryCols.add(col);
          tailCols.add(col);
        }
      }
    }
    return { boundaryCols, tailCols };
  }

  function applyComboVerticalSeparators() {
    const { boundaryCols, tailCols } = getComboSeparatorColumns();
    const tables = [ui.table, ui.headerTable].filter(Boolean);
    tables.forEach((table) => {
      table.querySelectorAll('.combo-sep-right, .combo-sep-right-tail').forEach((cell) => {
        cell.classList.remove('combo-sep-right', 'combo-sep-right-tail');
      });
      if (!boundaryCols.size) return;
      const rows = Array.from(table.rows || []);
      if (!rows.length) return;
      const { cellPositions } = buildCellMatrixFromRows(rows, { table });
      rows.forEach((row) => {
        const isFrameOrNotesRow = row.classList
          && (row.classList.contains('combo-row-frame') || row.classList.contains('combo-row-notes'));
        if (isFrameOrNotesRow) return;
        Array.from(row.children || []).forEach((cell) => {
          const pos = cellPositions.get(cell);
          if (!pos) return;
          const colEnd = pos.col + pos.colspan - 1;
          if (!boundaryCols.has(colEnd)) return;
          cell.classList.add('combo-sep-right');
          if (tailCols.has(colEnd)) {
            cell.classList.add('combo-sep-right-tail');
          }
        });
      });
    });
  }

  function buildComboColumnEntriesFromHeader(table) {
    if (!table) return [];
    const thead = table.tHead || table.querySelector('thead');
    const headerRows = thead ? Array.from(thead.rows) : Array.from(table.rows).slice(0, 2);
    if (!headerRows.length) return [];
    const row1 = headerRows[0];
    const row2 = headerRows[1] || null;
    const { cellPositions, colCount } = buildCellMatrixFromRows(headerRows, { table });
    const cellFor = (row, colIndex) => {
      if (!row) return null;
      const cells = Array.from(row.cells || []);
      return (
        cells.find((cell) => {
          const pos = cellPositions.get(cell);
          if (!pos) return false;
          return colIndex >= pos.col && colIndex <= pos.col + pos.colspan - 1;
        }) || null
      );
    };

    const entries = [];
    for (let col = 1; col <= colCount; col += 1) {
      if (col === 1) continue;
      const subCell = row2 ? cellFor(row2, col) : null;
      const subLabel = normalizeHeaderLabel(subCell ? subCell.textContent : '');
      const groupCell = cellFor(row1, col);
      const groupLabel = normalizeHeaderLabel(groupCell ? groupCell.textContent : '');
      let leafCell = subCell;
      let leafLabel = subLabel;
      if (!leafLabel) {
        leafCell = groupCell;
        leafLabel = groupLabel;
      }
      if (!leafCell || !leafLabel) continue;
      let label = leafLabel;
      if (leafCell !== groupCell && groupLabel && groupLabel !== leafLabel) {
        label = `${groupLabel}/${leafLabel}`;
      }
      entries.push({
        label,
        columns: [col],
        colStart: col,
      });
    }
    return entries.sort((a, b) => a.colStart - b.colStart);
  }

  function getComboColumnEntries() {
    if (state.baseColumnEntries && state.baseColumnEntries.length) {
      return state.baseColumnEntries.map((entry) => ({
        label: entry.label,
        columns: entry.columns.slice(),
        colStart: entry.colStart,
      }));
    }
    return buildComboColumnEntriesFromHeader(ui.table);
  }

  function ensureComboColumnTogglePanel() {
    if (!ui.comboView) return null;
    let panel = qs('comboColumnTogglePanel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'comboColumnTogglePanel';
      panel.className = 'combo-col-panel hidden';
      ui.comboView.appendChild(panel);
      panel.addEventListener('click', (ev) => ev.stopPropagation());
    }
    if (!document.body.dataset.comboColumnToggleBound) {
      document.addEventListener('click', () => {
        if (!panel || panel.classList.contains('hidden')) return;
        panel.classList.add('hidden');
      });
      document.body.dataset.comboColumnToggleBound = 'true';
    }
    return panel;
  }

  function renderComboColumnPanel(panel, entries) {
    if (!panel) return;
    panel.innerHTML = '';
    if (!entries || !entries.length) return;
    const forcedHiddenCols = getForcedHiddenColumns();
    const grid = document.createElement('div');
    grid.className = 'combo-col-panel-grid';
    entries.forEach((entry) => {
      if ((entry.columns || []).some((col) => forcedHiddenCols.has(col))) return;
      const label = document.createElement('label');
      label.className = 'combo-col-checkbox';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.dataset.columns = entry.columns.join(',');
      const hiddenCount = entry.columns.filter((col) => state.hiddenColumns.has(col)).length;
      input.checked = hiddenCount === 0;
      input.indeterminate = hiddenCount > 0 && hiddenCount < entry.columns.length;
      input.addEventListener('change', () => {
        const cols = (input.dataset.columns || '')
          .split(',')
          .map((val) => Number.parseInt(val, 10))
          .filter((val) => Number.isFinite(val));
        setComboColumnsHidden(cols, !input.checked);
      });
      const text = document.createElement('span');
      text.textContent = entry.label;
      label.appendChild(input);
      label.appendChild(text);
      grid.appendChild(label);
    });
    panel.appendChild(grid);
  }

  function setComboColumnsHidden(columns, hidden) {
    if (!columns || !columns.length) return;
    const forcedHiddenCols = getForcedHiddenColumns();
    let changed = false;
    columns.forEach((col) => {
      if (!Number.isFinite(col)) return;
      if (col <= 2) return;
      if (hidden) {
        if (!state.hiddenColumns.has(col)) {
          state.hiddenColumns.add(col);
          changed = true;
        }
      } else if (!forcedHiddenCols.has(col) && state.hiddenColumns.has(col)) {
        state.hiddenColumns.delete(col);
        changed = true;
      }
    });
    if (!changed) return;
    state.columnPreset = 'custom';
    state.customHiddenColumns = new Set(state.hiddenColumns);
    resetHeaderSpans(ui.table);
    updateColumnCompactMode();
    applyHiddenColumns();
    applyComboColumnWidths();
    updatePresetButtons();
    if (ui.headerTable) {
      syncComboHeaderTable();
    }
    scheduleComboLayoutStabilize();
    saveUiPrefs();
  }

  function getVisibleFieldSet(presetKey) {
    const fieldMap = getFieldColumnMap();
    if (!fieldMap.size) return new Set();
    const alwaysHidden = getAlwaysHiddenFields();
    if (!presetKey || presetKey === 'full' || presetKey === 'all') {
      const visibleAll = new Set(fieldMap.keys());
      alwaysHidden.forEach((field) => visibleAll.delete(field));
      return visibleAll;
    }
    const preset = COLUMN_PRESETS.find((item) => item.key === presetKey);
    const visible = new Set(ALWAYS_VISIBLE_FIELDS);
    const showAkiPoisonColumnsByDefault = isAkiPoisonDotToggleSupported()
      && (presetKey === 'full' || presetKey === 'all');
    if (showAkiPoisonColumnsByDefault) {
      AKI_POISON_VARIANT_FIELDS.forEach((field) => visible.add(field));
    }
    if (preset && Array.isArray(preset.fields)) {
      preset.fields.forEach((field) => visible.add(field));
    }
    alwaysHidden.forEach((field) => visible.delete(field));
    return visible;
  }

  function isCompactColumnMode() {
    const hidden = Array.from(state.hiddenColumns || []).filter((col) => col > 2);
    return hidden.length > 0;
  }

  function updateColumnCompactMode() {
    if (!ui.comboView) return;
    ui.comboView.classList.toggle('combo-compact-cols', isCompactColumnMode());
  }

  function applyColumnPreset(presetKey) {
    const fieldMap = getFieldColumnMap();
    if (!fieldMap.size) return;
    resetHeaderSpans(ui.table);
    if (presetKey === 'custom') {
      // Keep custom visibility independent from preset views (basic/simple/full).
      const nextHidden = (state.customHiddenColumns && state.customHiddenColumns.size)
        ? new Set(state.customHiddenColumns)
        : new Set();
      nextHidden.delete(1);
      nextHidden.delete(2);
      const enforcedHidden = enforceForcedHiddenColumns(nextHidden, fieldMap);
      state.hiddenColumns = enforcedHidden;
      state.runtimeHiddenColumns = new Set(enforcedHidden);
      state.customHiddenColumns = new Set(enforcedHidden);
      state.columnPreset = 'custom';
      updateColumnCompactMode();
      applyHiddenColumns();
      applyComboColumnWidths();
      updatePresetButtons();
      if (ui.headerTable) {
        syncComboHeaderTable();
      }
      scheduleComboLayoutStabilize();
      const panel = qs('comboColumnTogglePanel');
      if (panel && !panel.classList.contains('hidden')) {
        const entries = getComboColumnEntries();
        renderComboColumnPanel(panel, entries);
      }
      saveUiPrefs();
      return;
    }
    const visibleFields = getVisibleFieldSet(presetKey);
    const nextHidden = new Set();
    fieldMap.forEach((colIndex, field) => {
      if (!visibleFields.has(field)) {
        nextHidden.add(colIndex);
      }
    });
    // Safety: in AKI basic/simple presets, poison-variant columns must stay hidden.
    if (isAkiPoisonDotToggleSupported() && (presetKey === 'basic' || presetKey === 'simple')) {
      AKI_POISON_VARIANT_FIELDS.forEach((field) => {
        const colIndex = Number(fieldMap.get(field) || 0);
        if (colIndex > 0) nextHidden.add(colIndex);
      });
    }
    const enforcedHidden = enforceForcedHiddenColumns(nextHidden, fieldMap);
    state.hiddenColumns = enforcedHidden;
    state.runtimeHiddenColumns = new Set(enforcedHidden);
    state.columnPreset = presetKey || 'custom';
    updateColumnCompactMode();
    applyHiddenColumns();
    applyComboColumnWidths();
    updatePresetButtons();
    if (ui.headerTable) {
      syncComboHeaderTable();
    }
    scheduleComboLayoutStabilize();
    const panel = qs('comboColumnTogglePanel');
    if (panel && !panel.classList.contains('hidden')) {
      const entries = getComboColumnEntries();
      renderComboColumnPanel(panel, entries);
    }
    saveUiPrefs();
  }

  function updateAkiPoisonVariantHeaderLabels(lang) {
    // Poison variant columns use fixed labels and are shown/hidden per character.
    void lang;
  }

  function syncAkiPoisonVariantColumns() {
    const fieldMap = getFieldColumnMap();
    if (!fieldMap.size) return;
    void fieldMap;
    applyColumnPreset(state.columnPreset || 'basic');
    updateAkiPoisonVariantHeaderLabels(getComboLang());
  }

  function positionColumnEditPanel(panel, anchor) {
    if (!panel || !anchor) return;
    const place = () => {
      const anchorRect = anchor.getBoundingClientRect();
      const panelWidth = panel.offsetWidth || 360;
      const measuredHeight = panel.offsetHeight || 0;
      const panelHeight = measuredHeight > 80 ? measuredHeight : 420;
      const margin = 8;
      const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 1280;
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 720;
      const rootStyle = window.getComputedStyle(document.documentElement);
      const footerVar = Number.parseFloat(rootStyle.getPropertyValue('--site-footer-height')) || 0;
      const footerReserve = Math.max(footerVar, 24);
      const desiredLeft = anchorRect.right - panelWidth;
      const desiredTop = anchorRect.bottom + 6;
      const maxLeft = Math.max(margin, viewportWidth - panelWidth - margin);
      const maxTop = Math.max(margin, viewportHeight - footerReserve - panelHeight - margin);
      const left = Math.min(maxLeft, Math.max(margin, desiredLeft));
      const top = Math.min(maxTop, Math.max(margin, desiredTop));
      panel.style.left = `${left}px`;
      panel.style.top = `${top}px`;
      panel.style.bottom = 'auto';
    };
    place();
    window.requestAnimationFrame(place);
  }

  function ensureColumnPresetControls() {
    if (!ui.comboView) return;
    const rowToggles = qs('comboRowToggles');
    if (!rowToggles) return;
    // Keep the row-toggle guide button pinned to the right of column preset buttons
    // regardless of which tutorial flow it opens.
    const tableGuideTrigger = rowToggles.querySelector('.tutorial-flow-trigger');
    let controls = qs('comboColumnControls');
    if (!controls) {
      controls = document.createElement('div');
      controls.id = 'comboColumnControls';
      controls.className = 'combo-col-controls';
      rowToggles.appendChild(controls);
    }
    if (controls.dataset.built === 'true') {
      if (tableGuideTrigger && tableGuideTrigger.parentElement === rowToggles) {
        rowToggles.appendChild(tableGuideTrigger);
      }
      return;
    }
    controls.dataset.built = 'true';

    const label = document.createElement('span');
    label.className = 'combo-col-label';
    label.textContent = comboT('columns.label') || '列:';
    controls.appendChild(label);

    const presetWrap = document.createElement('div');
    presetWrap.className = 'combo-col-presets';
    COLUMN_PRESETS.forEach((preset) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'combo-action-btn combo-col-preset';
      btn.dataset.preset = preset.key;
      btn.dataset.i18nKey = preset.labelKey || '';
      btn.textContent = comboT(preset.labelKey || '') || preset.label;
      btn.addEventListener('click', (ev) => {
        if (preset.custom) {
          ev.stopPropagation();
          applyColumnPreset('custom');
          const panel = ensureComboColumnTogglePanel();
          if (!panel) return;
          const entries = getComboColumnEntries();
          renderComboColumnPanel(panel, entries);
          panel.classList.toggle('hidden');
          if (!panel.classList.contains('hidden')) {
            positionColumnEditPanel(panel, btn);
          }
          state.columnPreset = 'custom';
          updatePresetButtons();
          return;
        }
        applyColumnPreset(preset.key);
      });
      presetWrap.appendChild(btn);
    });
    controls.appendChild(presetWrap);
    if (tableGuideTrigger && tableGuideTrigger.parentElement === rowToggles) {
      rowToggles.appendChild(tableGuideTrigger);
    }
    updatePresetButtons();
  }

  function updatePresetButtons() {
    const controls = qs('comboColumnControls');
    if (!controls) return;
    const activeKey = state.columnPreset || 'full';
    controls.querySelectorAll('.combo-col-preset').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.preset === activeKey);
    });
  }

  function setUiLayoutMode(mode, options = {}) {
    const next = normalizeUiLayoutMode(mode);
    state.uiLayout = next;
    if (ui.comboView) {
      ui.comboView.dataset.layout = next;
    }
    updateUiLayoutControls();
    if (!options || options.save !== false) {
      saveUiPrefs();
    }
  }

  function updateUiLayoutControls(lang) {
    const root = qs('comboLayoutGlobal');
    // Layout toggle is intentionally removed for now.
    if (root && root.parentElement) root.parentElement.removeChild(root);
  }

  function ensureGlobalLayoutControl() {
    // Layout toggle is intentionally removed for now.
    const root = qs('comboLayoutGlobal');
    if (root && root.parentElement) root.parentElement.removeChild(root);
  }

  function forceColumnWidthByField(rows, field, width) {
    if (!ui.table || !rows || !rows.length || !field || !width) return;
    const fieldEl = ui.table.querySelector(`[data-field="${field}"]`);
    if (!fieldEl) return;
    const baseCell = fieldEl.closest('td,th');
    if (!baseCell || !baseCell.parentElement) return;
    const columnIndex = getCellColumnIndex(baseCell);
    if (!columnIndex) return;

    rows.forEach((row) => {
      const cell = getCellAtColumn(row, columnIndex);
      if (!cell) return;
      const span = Number(cell.getAttribute('colspan') || 1);
      if (span !== 1) return;
      cell.style.setProperty('width', `${width}px`, 'important');
      cell.style.setProperty('min-width', `${width}px`, 'important');
      cell.style.setProperty('max-width', `${width}px`, 'important');
    });
  }

  function getCellColumnIndex(cell) {
    const row = cell.parentElement;
    if (!row) return null;
    let col = 1;
    for (const item of Array.from(row.children)) {
      const span = Number(item.getAttribute('colspan') || 1);
      if (item === cell) return col;
      col += span;
    }
    return null;
  }

  function getCellAtColumn(row, columnIndex) {
    let col = 1;
    for (const item of Array.from(row.children)) {
      const span = Number(item.getAttribute('colspan') || 1);
      const end = col + span - 1;
      if (columnIndex >= col && columnIndex <= end) return item;
      col += span;
    }
    return null;
  }


  function buildFrameRow(group) {
    const row = group.rows.frame_meter;
    if (!row) return;
    const cells = row.querySelectorAll('td');
    const labelIndex = findLabelCellIndex(row, ['フレーム', 'frame', 'タグ', 'tag']);
    if (labelIndex < 0) return;
    const labelCell = cells[labelIndex];
    if (!labelCell) return;
    const labelCol = getCellColumnIndex(labelCell);
    if (!labelCol) return;
    const targetCell = getCellAtColumn(row, labelCol + 1);
    if (!targetCell) return;
    const wrap = document.createElement('div');
    wrap.className = 'combo-tags-wrap';

    const chips = document.createElement('div');
    chips.className = 'combo-tags-chips';
    chips.dataset.row = String(group.index);
    wrap.appendChild(chips);
    group.tagsChips = chips;

    const input = buildMultiInput('tags', group, []);
    input.classList.add('combo-tags-input');
    input.placeholder = getComboLang() === 'en' ? 'Tags…' : 'タグ…';
    wrap.appendChild(input);

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'combo-tags-add-btn';
    addBtn.textContent = '+';
    addBtn.title = getComboLang() === 'en' ? 'Add tags' : 'タグ追加';
    addBtn.dataset.row = String(group.index);
    addBtn.dataset.field = 'tags';
    wrap.appendChild(addBtn);
    group.tagsAddBtn = addBtn;

    placeControl(targetCell, wrap);
  }

  function placeControl(cell, control) {
    if (!cell || !control) return;
    const target = cell.querySelector('p') || cell;
    while (target.firstChild) target.removeChild(target.firstChild);
    target.appendChild(control);
  }

  function buildInput(field, group, opts = {}) {
    const input = field === 'combo_notes'
      ? document.createElement('textarea')
      : document.createElement('input');
    const isNumeric = NUMERIC_FIELDS.has(field);
    if (input.tagName === 'INPUT') {
      input.type = isNumeric ? 'text' : (opts.type || 'text');
    } else {
      input.rows = 1;
      input.wrap = 'soft';
    }
    if (opts.step) input.step = opts.step;
    input.className = 'cell-input';
    input.dataset.field = field;
    input.dataset.row = String(group.index);
    input.autocomplete = 'off';
    input.spellcheck = false;
    if (isNumeric) {
      input.inputMode = 'numeric';
      input.dataset.numeric = 'true';
    }
    if (field === 'combo_url') {
      input.classList.add('combo-url-input');
      input.title = getComboLang() === 'en'
        ? 'Double-click to open URL'
        : 'ダブルクリックでURLを開く';
    }
    group.inputs[field] = input;
    return input;
  }

  function buildSelect(field, group, options) {
    const select = document.createElement('select');
    select.dataset.field = field;
    select.dataset.row = String(group.index);
    options.forEach((opt) => {
      select.appendChild(new Option(opt.label, opt.value));
    });
    group.inputs[field] = select;
    return select;
  }

  function buildContentEditable(field, group) {
    const span = document.createElement('span');
    span.className = 'cmd-input';
    span.dataset.field = field;
    span.dataset.row = String(group.index);
    span.setAttribute('spellcheck', 'false');
    span.spellcheck = false;
    span.setAttribute('autocorrect', 'off');
    span.setAttribute('autocapitalize', 'off');
    span.setAttribute('autocomplete', 'off');
    if (field === 'buttons') {
      span.contentEditable = 'false';
      span.tabIndex = -1;
      span.classList.add('cmd-output');
      span.setAttribute('aria-readonly', 'true');
    } else {
      span.contentEditable = 'true';
      span.tabIndex = 0;
    }
    if (field === 'command') {
      span.style.setProperty('font-size', 'var(--command-font-size, 12px)', 'important');
      span.style.setProperty('line-height', '1.1', 'important');
    }
    group.inputs[field] = span;
    return span;
  }

  function buildMultiInput(field, group, options) {
    const input = buildInput(field, group, { type: 'text' });
    input.classList.add('multi-input');
    input.dataset.options = JSON.stringify(options || []);
    return input;
  }

  function getRowLabel(row) {
    const cells = row.querySelectorAll('td');
    if (!cells.length) return '';
    for (const cell of Array.from(cells)) {
      const labelText = (cell.textContent || '').replace(/\s+/g, '').toLowerCase();
      if (!labelText) continue;
      if (labelText.includes('コマンド') || labelText.includes('command')) return 'command';
      if (labelText.includes('ボタン') || labelText.includes('button')) return 'buttons';
      if (labelText.includes('備考') || labelText.includes('note')) return 'notes';
      if (labelText.includes('フレーム') || labelText.includes('frame')) return 'frame_meter';
      if (labelText.includes('タグ') || labelText.includes('tag')) return 'frame_meter';
    }
    return '';
  }

  function getFrameMeterLabelHtml(lang, withBreak) {
    const active = lang || getComboLang();
    if (active === 'en') return 'Tags';
    return 'タグ';
  }

  function ensureFrameMeterLabelBreak(row, groupIndex) {
    if (!row) return;
    const cell = row.querySelector('td');
    if (!cell) return;
    const target = cell.querySelector('p') || cell;
    target.innerHTML = getFrameMeterLabelHtml(getComboLang(), true);
  }

  function applyFieldBasedDamageSubHeaders(table, lang) {
    if (!table) return;
    const headerRows = table.tHead
      ? Array.from(table.tHead.rows).slice(0, 2)
      : Array.from(table.rows).slice(0, 2);
    if (headerRows.length < 2) return;
    const subHeaderRow = headerRows[1];
    if (!subHeaderRow) return;
    const fieldMap = getFieldColumnMap();
    if (!fieldMap || !fieldMap.size) return;
    const matrixInfo = buildCellMatrixFromRows(headerRows, { table });
    const matrix = matrixInfo && matrixInfo.matrix ? matrixInfo.matrix : [];
    const subRowIndex = headerRows.indexOf(subHeaderRow);

    const labels = {
      damage_jp: { jp: 'ジャスパ後', en: 'After Just Parry' },
      damage_bo_guard: { jp: 'BOガード時', en: 'BO Block' },
      damage_normal: { jp: '通常', en: 'Normal' },
      damage_counter: { jp: 'C', en: 'C' },
      damage_punish: { jp: 'PC', en: 'PC' },
      damage_poison_normal: { jp: '通常(毒)', en: 'Normal (Poison)' },
      damage_poison_counter: { jp: 'C(毒)', en: 'C (Poison)' },
      damage_poison_punish: { jp: 'PC(毒)', en: 'PC (Poison)' },
      damage_normal_ca: { jp: '通常(CA)', en: 'Normal (CA)' },
      damage_counter_ca: { jp: 'C(CA)', en: 'C (CA)' },
      damage_punish_ca: { jp: 'PC(CA)', en: 'PC (CA)' },
      damage_poison_normal_ca: { jp: '通常(毒/CA)', en: 'Normal (Poison/CA)' },
      damage_poison_counter_ca: { jp: 'C(毒/CA)', en: 'C (Poison/CA)' },
      damage_poison_punish_ca: { jp: 'PC(毒/CA)', en: 'PC (Poison/CA)' },
    };

    Object.entries(labels).forEach(([field, text]) => {
      const colIndex = Number(fieldMap.get(field) || 0);
      if (!colIndex) return;
      const rowCells = matrix[subRowIndex] || [];
      const cell = rowCells[colIndex];
      if (!cell || cell.parentElement !== subHeaderRow) return;
      cell.textContent = lang === 'en' ? text.en : text.jp;
    });
  }

  function applyComboHeaderTranslations(table, lang) {
    if (!table) return;
    const activeLang = lang || getComboLang();
    const headerRows = table.tHead
      ? Array.from(table.tHead.rows).slice(0, 2)
      : Array.from(table.rows).slice(0, 2);
    headerRows.forEach((row) => {
      Array.from(row.children).forEach((cell) => {
        const text = normalizeComboLabel(cell.textContent);
        const entry = COMBO_HEADER_LOOKUP.get(text);
        if (!entry) return;
        if (!cell.dataset.i18nJp) cell.dataset.i18nJp = cell.innerHTML;
        if (!cell.dataset.i18nEn) cell.dataset.i18nEn = entry.en;
        if (activeLang === 'en') {
          cell.innerHTML = cell.dataset.i18nEn;
        } else {
          cell.innerHTML = cell.dataset.i18nJp;
        }
      });
    });
    applyFieldBasedDamageSubHeaders(table, activeLang);
    applyComboHeaderTooltips(table, activeLang);
  }

  function applyComboRowLabels(lang) {
    if (!ui.table) return;
    const active = lang || getComboLang();
    Array.from(ui.table.querySelectorAll('tr')).forEach((row) => {
      const labelKey = row.dataset && row.dataset.rowLabel ? row.dataset.rowLabel : getRowLabel(row);
      if (!labelKey) return;
      const cell = row.querySelector('td');
      if (!cell) return;
      const target = cell.querySelector('p') || cell;
      if (labelKey === 'frame_meter') {
        target.innerHTML = getFrameMeterLabelHtml(active, true);
        return;
      }
      const text = comboT(`rows.${labelKey}`, active);
      if (text) target.textContent = text;
    });
  }

  function applyComboFilterLabels(lang) {
    const panel = qs('comboFilterPanel');
    if (!panel) return;
    ensureRangeCategoryLayout(panel);
    const active = lang || getComboLang();
    const rangeSummary = panel.querySelector('.search-advanced-additional-options summary');
    if (rangeSummary) {
      rangeSummary.textContent = comboT('filter.range_title', active) || rangeSummary.textContent;
    }
    const labelMap = {
      field_search: comboT('filter.field_search', active),
      control: comboT('filter.control', active),
      distance: comboT('filter.distance', active),
      position: comboT('filter.position', active),
      counter: comboT('filter.counter', active),
      bo: comboT('filter.bo', active),
      vs: comboT('filter.vs', active),
      interrupt: comboT('filter.interrupt', active),
      safe_jump: comboT('filter.safe_jump', active),
      sa: comboT('filter.sa', active),
      special: comboT('filter.special', active),
      version: comboT('filter.version', active),
    };
    panel.querySelectorAll('.control-label').forEach((label) => {
      if (!label.dataset.i18nKey) {
        const text = (label.textContent || '').replace(/\s+/g, '');
        if (text.includes('フィールド検索') || text.toLowerCase().includes('fieldsearch')) label.dataset.i18nKey = 'field_search';
        else if (text.includes('操作方法') || text.toLowerCase().includes('control')) label.dataset.i18nKey = 'control';
        else if (text.includes('距離') || text.toLowerCase().includes('distance')) label.dataset.i18nKey = 'distance';
        else if (text.includes('位置') || text.toLowerCase().includes('position')) label.dataset.i18nKey = 'position';
        else if (text.includes('カウンター') || text.toLowerCase().includes('counter')) label.dataset.i18nKey = 'counter';
        else if (text.includes('BO') || text.toLowerCase().includes('bo')) label.dataset.i18nKey = 'bo';
        else if (text.includes('対応キャラ') || text.toLowerCase().includes('vs')) label.dataset.i18nKey = 'vs';
        else if (text.includes('割込') || text.toLowerCase().includes('interrupt')) label.dataset.i18nKey = 'interrupt';
        else if (text.includes('詐欺') || text.toLowerCase().includes('safe')) label.dataset.i18nKey = 'safe_jump';
        else if (text.toLowerCase() === 'sa') label.dataset.i18nKey = 'sa';
        else if (text.includes('特殊条件') || text.toLowerCase().includes('special')) label.dataset.i18nKey = 'special';
        else if (text.toLowerCase().includes('ver')) label.dataset.i18nKey = 'version';
      }
      const key = label.dataset.i18nKey;
      if (key && labelMap[key]) label.textContent = labelMap[key];
    });
    const fieldInput = panel.querySelector('#comboFilterFieldQuery');
    if (fieldInput) fieldInput.setAttribute('placeholder', comboT('filter.keyword', active) || 'Keyword');
    const fieldLabel = panel.querySelector('.field-search-inline-label');
    if (fieldLabel) fieldLabel.textContent = comboT('filter.field_spec', active) || 'Field:';

    panel.querySelectorAll('label.checkbox-item').forEach((label) => {
      const input = label.querySelector('input');
      const span = label.querySelector('span');
      if (!input || !span) return;
      const name = input.name || '';
      if (name.includes('comboFilter-field')) {
        if (input.value === 'command') span.textContent = comboT('rows.command', active) || 'Command';
        if (input.value === 'notes') span.textContent = comboT('rows.notes', active) || 'Notes';
        if (input.value === 'oki') span.textContent = comboT('filter.oki', active) || 'Meaty';
      } else if (name.includes('comboFilter-mode')) {
        if (input.value === 'classic') span.textContent = comboValueLabel('classic', 'Classic', active);
        if (input.value === 'modern') span.textContent = comboValueLabel('modern', 'Modern', active);
        if (input.value === 'both') span.textContent = comboValueLabel('both', '両方', active);
      } else if (name.includes('comboFilter-position')) {
        if (input.value === '地上') span.textContent = comboValueLabel('ground', '地上', active);
        if (input.value === '空中') span.textContent = comboValueLabel('air', '空中', active);
        if (input.value === '壁') span.textContent = comboValueLabel('wall', '壁', active);
        if (input.value === '逆壁') span.textContent = comboValueLabel('reverse_wall', '逆壁', active);
        if (input.value === '壁付近') span.textContent = comboValueLabel('near_wall', '壁付近', active);
        if (input.value === '端端') span.textContent = comboValueLabel('far_wall', '端端', active);
      } else if (name.includes('comboFilter-distance')) {
        if (input.value === '密着') span.textContent = comboValueLabel('close', '密着', active);
        if (input.value === '先端' || input.value === 'å…ˆ端') span.textContent = comboValueLabel('tip', '先端', active);
      } else if (name.includes('comboFilter-bo')) {
        if (input.value === 'スタン') span.textContent = comboValueLabel('stun', 'スタン', active);
      } else if (name.includes('comboFilter-vs')) {
        if (!input.value || input.value === '-' || input.value === '全キャラ') span.textContent = '-';
        if (input.value === 'デカキャラのみ') span.textContent = comboValueLabel('big_only', 'デカキャラのみ', active);
        if (input.value === 'デカキャラ以外') span.textContent = comboValueLabel('no_big', 'デカキャラ以外', active);
        if (input.value === 'ザンギエフ') span.textContent = comboValueLabel('zangief', 'ザンギエフ', active);
      } else if (name.includes('comboFilter-interrupt')) {
        if (input.value === '可') span.textContent = comboValueLabel('yes', '可', active);
        if (input.value === '不可' || input.value === '??') span.textContent = comboValueLabel('no', '不可', active);
      } else if (name.includes('comboFilter-safe_jump')) {
        if (input.value === '準') span.textContent = comboValueLabel('semi', '準', active);
        if (input.value === '後転可') span.textContent = comboValueLabel('safe_jump_backrise', '後転可', active);
        if (input.value === 'その場のみ') span.textContent = comboValueLabel('safe_jump_neutral_only', 'その場のみ', active);
        if (input.value === '後転可+その場めくり') span.textContent = comboValueLabel('safe_jump_backrise_crossup', '後転可+その場めくり', active);
        if (input.value === '可') span.textContent = comboValueLabel('safe_jump_backrise', '後転可', active);
        if (input.value === '後転可、その場のみ') span.textContent = comboValueLabel('semi', '準', active);
        if (input.value === '不可' || input.value === '??') span.textContent = comboValueLabel('no', '不可', active);
      } else if (name.includes('comboFilter-command_scope')) {
        if (input.value === 'first_hit') span.textContent = comboT('filter.command_first_hit', active) || 'First Hit';
        if (input.value === 'any') span.textContent = comboT('filter.command_any', active) || 'Any';
      }
    });

    const applyOptionLabels = (containerId, options, extraMap = {}) => {
      const container = panel.querySelector(`#${containerId}`);
      if (!container) return;
      const map = new Map();
      options.forEach((opt) => map.set(opt.value, opt.label));
      Object.entries(extraMap).forEach(([key, value]) => map.set(key, value));
      container.querySelectorAll('label.checkbox-item').forEach((label) => {
        const input = label.querySelector('input');
        const span = label.querySelector('span');
        if (!input || !span) return;
        const text = map.get(input.value);
        if (text != null) span.textContent = text;
      });
    };

    refreshSaFilterGroup(panel, active);
    refreshSpecialConditionFilterGroup(panel, active);
    applyOptionLabels('comboFilterVersionGroup', getGameVersionOptions(active), {
      'その他': comboValueLabel('other', 'Other', active),
    });

    panel.querySelectorAll('.range-row').forEach((row) => {
      const field = row.dataset.field;
      const label = row.querySelector('.range-label');
      if (!field || !label) return;
      const text = getRangeLabel(field, active);
      if (text) label.innerHTML = text;
    });
    panel.querySelectorAll('[data-range-section]').forEach((th) => {
      const key = th.dataset.rangeSection;
      if (!key) return;
      const text = comboT(`filter.range_group_${key}`, active);
      if (text) th.textContent = text;
    });
  }

  function getSelectOptionLabel(field, value, lang) {
    const active = lang || getComboLang();
    if (field === 'control_mode') {
      if (!value) return '-';
      if (value === 'classic') return comboValueLabel('classic', 'Classic', active);
      if (value === 'modern') return comboValueLabel('modern', 'Modern', active);
      if (value === '両方') return comboValueLabel('both', '両方', active);
      return value;
    }
    if (field === 'distance') {
      if (!value || value === '-') return '-';
      if (value === '密着') return comboValueLabel('close', '密着', active);
      if (value === '先端' || value === 'å…ˆ端') return comboValueLabel('tip', '先端', active);
      return value;
    }
    if (field === 'position') {
      if (value === '地上') return comboValueLabel('ground', '地上', active);
      if (value === '空中') return comboValueLabel('air', '空中', active);
      if (value === '壁') return comboValueLabel('wall', '壁', active);
      if (value === '逆壁') return comboValueLabel('reverse_wall', '逆壁', active);
      if (value === '壁付近') return comboValueLabel('near_wall', '壁付近', active);
      if (value === '端端') return comboValueLabel('far_wall', '端端', active);
      return value;
    }
    if (field === 'bo_state') {
      if (!value) return '-';
      if (value === 'スタン') return comboValueLabel('stun', 'スタン', active);
      return value;
    }
    if (field === 'vs_character') {
      if (!value || value === '-' || value === '全キャラ') return '-';
      if (value === 'デカキャラのみ') return comboValueLabel('big_only', 'デカキャラのみ', active);
      if (value === 'デカキャラ以外') return comboValueLabel('no_big', 'デカキャラ以外', active);
      if (value === 'ザンギエフ') return comboValueLabel('zangief', 'ザンギエフ', active);
      return value;
    }
    if (field === 'safe_jump') {
      if (!value) return '-';
      if (value === '準') return comboValueLabel('semi', '準', active);
      if (value === '後転可') return comboValueLabel('safe_jump_backrise', '後転可', active);
      if (value === 'その場のみ') return comboValueLabel('safe_jump_neutral_only', 'その場のみ', active);
      if (value === '後転可+その場めくり') return comboValueLabel('safe_jump_backrise_crossup', '後転可+その場めくり', active);
      if (value === '可') return comboValueLabel('safe_jump_backrise', '後転可', active);
      if (value === '後転可、その場のみ') return comboValueLabel('semi', '準', active);
      if (value === '不可' || value === '??') return comboValueLabel('no', '不可', active);
      return value;
    }
    if (field === 'interrupt') {
      if (!value) return '-';
      if (value === '可') return comboValueLabel('yes', '可', active);
      if (value === '不可' || value === '??') return comboValueLabel('no', '不可', active);
      return value;
    }
    if (field === 'opponent_state') {
      if (!value) return '-';
      if (value === 'D' || value === 'ダウン') return comboValueLabel('kd', 'KD', active);
      if (value === 'KD') return comboValueLabel('kd', 'KD', active);
      if (value === 'ハードダウン') return comboValueLabel('hkd', 'HKD', active);
      if (value === 'HKD') return comboValueLabel('hkd', 'HKD', active);
      if (value === 'よろけ') return comboValueLabel('crumple', 'Crumple', active);
      if (value === 'Crumple') return comboValueLabel('crumple', 'Crumple', active);
      if (value === '壁バウンド') return comboValueLabel('wall_bounce', 'Wall Bounce', active);
      if (value === 'Wall Bounce') return comboValueLabel('wall_bounce', 'Wall Bounce', active);
      if (value === '壁張り付き') return comboValueLabel('wall_splat', 'Wall Splat', active);
      if (value === 'Wall Splat') return comboValueLabel('wall_splat', 'Wall Splat', active);
      if (value === '打ち上げ') return comboValueLabel('launch', 'Launch', active);
      if (value === 'Launch') return comboValueLabel('launch', 'Launch', active);
      return value;
    }
    if (field === 'side_switch') {
      if (!value) return '-';
      if (value === 'Yes' || value === '可') return comboValueLabel('yes', 'Yes', active);
      if (value === 'No' || value === '不可') return comboValueLabel('no', 'No', active);
      return value;
    }
    if (field === 'game_version') {
      if (!value) return '-';
      if (value === 'Other' || value === 'その他') return comboValueLabel('other', 'Other', active);
      return value;
    }
    return null;
  }

  function applyComboSelectLabels(lang) {
    const active = lang || getComboLang();
    if (ui.table) {
      ui.table.querySelectorAll('select[data-field]').forEach((select) => {
        const field = select.dataset.field;
        if (field === 'special_condition') return;
        Array.from(select.options).forEach((option) => {
          const label = getSelectOptionLabel(field, option.value, active);
          if (label != null) option.textContent = label;
        });
      });
    }
    if (ui.headerTable) {
      ui.headerTable.querySelectorAll('select[data-field]').forEach((select) => {
        const field = select.dataset.field;
        if (field === 'special_condition') return;
        Array.from(select.options).forEach((option) => {
          const label = getSelectOptionLabel(field, option.value, active);
          if (label != null) option.textContent = label;
        });
      });
    }
    refreshSpecialConditionTableInputs(active);
  }

  function applyComboDetailsLabels(lang) {
    const active = lang || getComboLang();
    const labelMap = {
      title: 'combo_details_title',
      tags: 'combo_details_tags',
      notes: 'combo_details_notes',
      oki: 'combo_details_oki',
      extra: 'combo_details_extra_notes',
      url: 'combo_details_url',
      head_this: 'combo_details_head_this',
      head_starter_avg: 'combo_details_head_starter_avg',
      head_rank: 'combo_details_head_rank',
      head_top: 'combo_details_head_top',
      head_top_combo: 'combo_details_head_top_combo',
      head_spent_avg: 'combo_details_head_spent_avg',
      head_rank_spent: 'combo_details_head_rank_spent',
      head_top_spent: 'combo_details_head_top_spent',
      head_top_combo_spent: 'combo_details_head_top_combo_spent',
      row_damage: 'combo_details_row_damage',
      row_dmg_dgauge: 'combo_details_row_dgauge_damage',
      row_dgauge_delta: 'combo_details_row_dgauge_delta',
      row_dgauge_eff: 'combo_details_row_dgauge_eff',
      row_sa_gain: 'combo_details_row_sa_gain',
      row_carry: 'combo_details_row_carry',
      row_frame_adv: 'combo_details_row_frame_adv',
    };
    const tooltipMap = {
      tip_this: 'combo_details_tip_this',
      tip_starter_avg: 'combo_details_tip_starter_avg',
      tip_rank: 'combo_details_tip_rank',
      tip_top: 'combo_details_tip_top',
      tip_top_combo: 'combo_details_tip_top_combo',
      tip_spent_avg: 'combo_details_tip_spent_avg',
      tip_rank_spent: 'combo_details_tip_rank_spent',
      tip_top_spent: 'combo_details_tip_top_spent',
      tip_top_combo_spent: 'combo_details_tip_top_combo_spent',
    };
    document.querySelectorAll('[data-combo-details-label]').forEach((el) => {
      if (el.id === 'comboDetailsTags') return;
      const key = String(el.dataset.comboDetailsLabel || '');
      const mapKey = labelMap[key] || key;
      const text = comboT(`ui.${mapKey}`, active);
      if (!text) return;
      if (text.includes('<br>')) el.innerHTML = text;
      else el.textContent = text;
    });
    document.querySelectorAll('[data-combo-details-tooltip]').forEach((el) => {
      const key = String(el.dataset.comboDetailsTooltip || '');
      const mapKey = tooltipMap[key] || key;
      const text = comboT(`ui.${mapKey}`, active);
      if (text) el.title = text;
    });
  }

  function applyComboTreePageLabels(lang) {
    const active = lang || getComboLang();
    const orderToggle = document.querySelector('#treeView .tree-order-toggle');
    if (orderToggle) {
      orderToggle.setAttribute('aria-label', comboT('ui.tree_rail_aria', active) || '');
    }
    const railDrive = qs('treeRailModeDrive');
    const railDamage = qs('treeRailModeDamage');
    if (railDrive) railDrive.textContent = comboT('ui.tree_rail_drive', active) || railDrive.textContent;
    if (railDamage) railDamage.textContent = comboT('ui.tree_rail_damage', active) || railDamage.textContent;
    const treeRefresh = qs('treeViewRefreshBtn');
    const treeExpandAll = qs('treeViewExpandAllBtn');
    const treeCollapseAll = qs('treeViewCollapseAllBtn');
    if (treeRefresh) treeRefresh.textContent = comboT('ui.tree_refresh', active) || treeRefresh.textContent;
    if (treeExpandAll) treeExpandAll.textContent = comboT('ui.tree_expand_all', active) || treeExpandAll.textContent;
    if (treeCollapseAll) treeCollapseAll.textContent = comboT('ui.tree_collapse_all', active) || treeCollapseAll.textContent;
    const countEl = qs('treeViewCount');
    if (countEl) {
      const total = Number(state.treeViewPlacedRowCount) || 0;
      countEl.textContent = total ? comboMsg('tree_combo_count', { n: total }, active) : '';
    }
    const treeCharImg = qs('treeCharImg');
    if (treeCharImg) treeCharImg.alt = comboT('ui.tree_char_alt', active) || treeCharImg.alt || '';
    const treeThumb = qs('treeDetailVideoThumb');
    if (treeThumb) treeThumb.alt = comboT('ui.tree_video_thumb_alt', active) || '';
    const pillPanel = qs('treePillFilterPopover');
    if (pillPanel) {
      const clearBtn = pillPanel.querySelector('.tree-pill-filter-btn[data-action="clear"]');
      const applyBtn = pillPanel.querySelector('.tree-pill-filter-btn[data-action="apply"]');
      if (clearBtn) clearBtn.textContent = comboT('filter.clear', active) || clearBtn.textContent;
      if (applyBtn) applyBtn.textContent = comboT('filter.apply', active) || applyBtn.textContent;
    }
    renderTreeInlineFilterGroups();
    refreshTreePillFilterButtons();
    renderTreeDetailPane();
  }

  function applyComboUiLabels(lang) {
    const active = lang || getComboLang();
    const quickLabel = qs('comboQuickInputLabel');
    if (quickLabel) quickLabel.textContent = comboT('ui.quick_input', active) || quickLabel.textContent;
    const inputTitle = document.querySelector('.combo-input-title');
    if (inputTitle) inputTitle.textContent = comboT('ui.input', active) || inputTitle.textContent;
    const customizeBtn = qs('comboCustomizeBtn');
    if (customizeBtn) customizeBtn.textContent = comboT('ui.customize', active) || customizeBtn.textContent;
    const createBtn = qs('comboCreateBtn');
    if (createBtn) createBtn.textContent = comboT('ui.create', active) || createBtn.textContent;
    const duplicateBtn = qs('comboDuplicateBtn');
    if (duplicateBtn) duplicateBtn.textContent = comboT('ui.duplicate', active) || duplicateBtn.textContent;
    const deleteBtn = qs('comboDeleteBtn');
    if (deleteBtn) deleteBtn.textContent = comboT('ui.delete', active) || deleteBtn.textContent;
    const dedupeBtn = qs('comboDedupeBtn');
    if (dedupeBtn) dedupeBtn.textContent = comboT('ui.dedupe', active) || dedupeBtn.textContent;
    const restoreBtn = qs('comboRestoreBtn');
    if (restoreBtn) restoreBtn.textContent = comboT('ui.restore', active) || restoreBtn.textContent;
    const notationBtn = qs('comboNotationBtn');
    if (notationBtn) notationBtn.textContent = comboT('ui.notation_dict', active) || notationBtn.textContent;
    const deviceSelect = qs('comboDeviceSelect');
    if (deviceSelect) {
      Array.from(deviceSelect.options).forEach((option) => {
        if (option.value === 'keyboard') option.textContent = comboT('ui.keyboard', active) || option.textContent;
        if (option.value === 'ps5') option.textContent = comboT('ui.ps5', active) || option.textContent;
        if (option.value === 'xbox') option.textContent = comboT('ui.xbox', active) || option.textContent;
        if (option.value === 'dinput') option.textContent = comboT('ui.dinput', active) || option.textContent;
      });
    }

    const keymap = qs('comboKeymapModal');
    if (keymap) {
      const title = keymap.querySelector('h3');
      if (title) title.textContent = comboT('ui.keymap_title', active) || title.textContent;
      const saveBtn = keymap.querySelector('button[data-action="save"]');
      if (saveBtn) saveBtn.textContent = comboT('ui.keymap_save', active) || saveBtn.textContent;
      const cancelBtn = keymap.querySelector('.combo-keymap-actions button[data-action="close"]');
      if (cancelBtn) cancelBtn.textContent = comboT('ui.keymap_cancel', active) || cancelBtn.textContent;
    }

    const restoreModal = qs('comboRestoreModal');
    if (restoreModal) {
      const title = restoreModal.querySelector('h3');
      if (title) title.textContent = comboT('ui.restore_title', active) || title.textContent;
      const applyBtn = restoreModal.querySelector('button[data-action="apply"]');
      if (applyBtn) applyBtn.textContent = comboT('ui.restore_apply', active) || applyBtn.textContent;
      const cancelBtn = restoreModal.querySelector('button[data-action="close"]');
      if (cancelBtn) cancelBtn.textContent = comboT('ui.restore_cancel', active) || cancelBtn.textContent;
      const notice = restoreModal.querySelector('.combo-restore-notice');
      if (notice) notice.textContent = comboT('ui.restore_notice', active) || notice.textContent;
      renderRestoreModalList(restoreModal);
    }

    const importTargetModal = qs('comboImportTargetModal');
    if (importTargetModal) {
      const labels = importTargetModal.querySelectorAll('[data-import-target-label]');
      labels.forEach((el) => {
        const key = el.dataset.importTargetLabel || '';
        const text = comboT(`ui.${key}`, active);
        if (text) el.textContent = text;
      });
      const xlsxLabels = importTargetModal.querySelectorAll('[data-xlsx-label]');
      xlsxLabels.forEach((el) => {
        const key = el.dataset.xlsxLabel || '';
        const text = comboT(`ui.${key}`, active);
        if (text) el.textContent = text;
      });
      const applyBtn = importTargetModal.querySelector('button[data-action="apply"]');
      if (applyBtn) applyBtn.textContent = comboT('ui.import_target_apply', active) || applyBtn.textContent;
      const cancelBtn = importTargetModal.querySelector('button[data-action="cancel"]');
      if (cancelBtn) cancelBtn.textContent = comboT('ui.import_target_cancel', active) || cancelBtn.textContent;
    }

    const notationModal = qs('comboNotationModal');
    if (notationModal) {
      const title = notationModal.querySelector('h3');
      if (title) title.textContent = comboT('ui.notation_title', active) || title.textContent;
      const closeBtn = notationModal.querySelector('button[data-action="close"]');
      if (closeBtn) closeBtn.textContent = comboT('ui.notation_close', active) || closeBtn.textContent;
      const desc = notationModal.querySelector('.combo-notation-desc');
      if (desc) desc.textContent = comboT('ui.notation_desc', active) || desc.textContent;
      const hints = notationModal.querySelectorAll('.combo-notation-hints li');
      if (hints[0]) hints[0].textContent = comboT('ui.notation_hint_1', active) || hints[0].textContent;
      if (hints[1]) hints[1].textContent = comboT('ui.notation_hint_2', active) || hints[1].textContent;
      if (hints[2]) hints[2].textContent = comboT('ui.notation_hint_3', active) || hints[2].textContent;
      const addBtn = notationModal.querySelector('button[data-action="add"]');
      if (addBtn) addBtn.textContent = comboT('ui.notation_add', active) || addBtn.textContent;
      const resetBtn = notationModal.querySelector('button[data-action="reset"]');
      if (resetBtn) resetBtn.textContent = comboT('ui.notation_reset', active) || resetBtn.textContent;
      const exportBtn = notationModal.querySelector('button[data-action="export"]');
      if (exportBtn) exportBtn.textContent = comboT('ui.notation_export', active) || exportBtn.textContent;
      const importBtn = notationModal.querySelector('button[data-action="import"]');
      if (importBtn) importBtn.textContent = comboT('ui.notation_import', active) || importBtn.textContent;
      const aliasInput = notationModal.querySelector('#comboNotationAliasInput');
      if (aliasInput) aliasInput.placeholder = comboT('ui.notation_input_alias', active) || aliasInput.placeholder;
      const lmInput = notationModal.querySelector('#comboNotationLmInput');
      if (lmInput) lmInput.placeholder = comboT('ui.notation_input_lm', active) || lmInput.placeholder;
      const displayLmInput = notationModal.querySelector('#comboNotationDisplayLmInput');
      if (displayLmInput) displayLmInput.placeholder = comboT('ui.notation_display_lm', active) || displayLmInput.placeholder;
      const displayJpInput = notationModal.querySelector('#comboNotationDisplayJpInput');
      if (displayJpInput) displayJpInput.placeholder = comboT('ui.notation_display_jp', active) || displayJpInput.placeholder;
      const displayEnInput = notationModal.querySelector('#comboNotationDisplayEnInput');
      if (displayEnInput) displayEnInput.placeholder = comboT('ui.notation_display_en', active) || displayEnInput.placeholder;
      const setDisplayBtn = notationModal.querySelector('button[data-action="set-display"]');
      if (setDisplayBtn) setDisplayBtn.textContent = comboT('ui.notation_display_set', active) || setDisplayBtn.textContent;
      const clearDisplayBtn = notationModal.querySelector('button[data-action="clear-display"]');
      if (clearDisplayBtn) clearDisplayBtn.textContent = comboT('ui.notation_display_clear', active) || clearDisplayBtn.textContent;
      const testInput = notationModal.querySelector('#comboNotationTestInput');
      if (testInput) testInput.placeholder = comboT('ui.notation_test_placeholder', active) || testInput.placeholder;
      const labels = notationModal.querySelectorAll('[data-notation-label]');
      labels.forEach((el) => {
        const key = el.dataset.notationLabel || '';
        const text = comboT(`ui.${key}`, active);
        if (text) el.textContent = text;
      });
      renderNotationMappingRows();
      renderNotationManagerRows();
      renderNotationDisplayRows();
      renderNotationImportPreviewRows();
      runNotationTestPreview();
    }

    const xlsxModal = qs('comboXlsxMapModal');
    if (xlsxModal) {
      const labels = xlsxModal.querySelectorAll('[data-xlsx-label]');
      labels.forEach((el) => {
        const key = el.dataset.xlsxLabel || '';
        const text = comboT(`ui.${key}`, active);
        if (text) el.textContent = text;
      });
      const notationLabels = xlsxModal.querySelectorAll('[data-notation-label]');
      notationLabels.forEach((el) => {
        const key = el.dataset.notationLabel || '';
        const text = comboT(`ui.${key}`, active);
        if (text) el.textContent = text;
      });
      const applyBtn = xlsxModal.querySelector('button[data-action="apply"]');
      if (applyBtn) applyBtn.textContent = comboT('ui.xlsx_map_apply', active) || applyBtn.textContent;
      const cancelBtn = xlsxModal.querySelector('button[data-action="cancel"]');
      if (cancelBtn) cancelBtn.textContent = comboT('ui.xlsx_map_cancel', active) || cancelBtn.textContent;
      if (xlsxModal._ctx) {
        renderXlsxMapFieldTables(xlsxModal);
        renderXlsxMapPreview(xlsxModal);
        renderXlsxMapUnknownManage(xlsxModal);
      }
    }

    const panel = qs('comboMultiPanel');
    if (panel && panel.classList.contains('active')) {
      const applyBtn = panel.querySelector('button[data-action="apply"]');
      if (applyBtn) applyBtn.textContent = comboT('ui.multi_apply', active) || applyBtn.textContent;
      const clearBtn = panel.querySelector('button[data-action="clear"]');
      if (clearBtn) clearBtn.textContent = comboT('ui.multi_clear', active) || clearBtn.textContent;
    }
    updateAllRowsToggleLabel(
      qs('toggleFrameRows'),
      qs('toggleButtonsRows'),
      qs('toggleNotesRows'),
      qs('toggleAllRowsBtn'),
      active
    );
    refreshMultiSelectPanel(active);
    refreshRowContextMenuLabels();
    updateComboGameVersionInfo(active);
    updateAutoInputToggleUi(active);
  }

  function applyComboLanguage(lang) {
    const active = lang || getComboLang();
    const columnControls = qs('comboColumnControls');
    if (columnControls) {
      const label = columnControls.querySelector('.combo-col-label');
      if (label) label.textContent = comboT('columns.label', active) || '列:';
      columnControls.querySelectorAll('.combo-col-preset').forEach((btn) => {
        const key = btn.dataset.i18nKey || '';
        const text = comboT(key, active);
        if (text) btn.textContent = text;
      });
    }
    applyComboHeaderTranslations(ui.table, active);
    if (ui.headerTable) applyComboHeaderTranslations(ui.headerTable, active);
    updateAkiPoisonVariantHeaderLabels(active);
    state.baseColumnEntries = buildComboColumnEntriesFromHeader(ui.table);
    applyComboRowLabels(active);
    applyComboFilterLabels(active);
    applyComboSelectLabels(active);
    applyComboUiLabels(active);
    applySampleComboLocalization(active);
    state.groups.forEach((group) => {
      const commandInput = group.inputs && group.inputs.command;
      const notesInput = group.inputs && group.inputs.combo_notes;
      const tagsInput = group.inputs && group.inputs.tags;
      const tagsAddBtn = group.tagsAddBtn || null;
      const combo = state.combos[group.index] || defaultCombo();
      if (commandInput && commandInput.classList && commandInput.classList.contains('cmd-input')) {
        commandInput.textContent = formatCommandForDisplay(combo.command || '', active);
        refreshCommandWarning(group.index);
      }
      if (notesInput && Object.prototype.hasOwnProperty.call(notesInput, 'value')) {
        notesInput.value = combo.combo_notes || '';
        if (notesInput.tagName === 'TEXTAREA') autoResizeNotesInput(notesInput);
      }
      if (tagsInput && tagsInput.classList && tagsInput.classList.contains('multi-input')) {
        tagsInput.placeholder = active === 'en' ? 'Tags…' : 'タグ…';
        // Stored as EN keys; chips handle localization.
        syncTagsChipsForRow(group.index);
      }
      if (tagsAddBtn) {
        tagsAddBtn.title = active === 'en' ? 'Add tags' : 'タグ追加';
      }
    });
    applyUiButtonLayout();
    applyKeymapToButtons();
    if (qs('comboKeymapGrid')) renderKeymapGrid();
    const bottomToggle = qs('comboBottomToggle');
    if (bottomToggle) updateBottomToggleState(bottomToggle);
    updateSaveStatusUI(state.isDirty, !!state.recoverySource);
    if (state.frameMeterModal && state.frameMeterModal.open) {
      renderComboDetailsModal(state.frameMeterModal.rowIndex);
    }

    refreshCompareTrayUi();
    const cmpOv = qs('comboCompareOverlay');
    if (cmpOv && !cmpOv.classList.contains('hidden')) {
      refreshComboCompareModalChrome();
      renderComboCompareModalTable();
    }

    applyComboDetailsLabels(active);
    applyComboTreePageLabels(active);
  }

  function applySampleComboLocalization(lang) {
    const active = lang || getComboLang();
    const sampleCommands = getSampleRouteSignatures();
    const jpSampleNotes = comboT('sample_notes', 'jp') || '基本コンボ';
    const enSampleNotes = comboT('sample_notes', 'en') || 'Basic Combo';
    let changed = false;

    state.combos.forEach((combo) => {
      if (!combo || typeof combo !== 'object') return;
      const command = normalizeSampleRouteSignature(combo.command || '');
      const notes = String(combo.combo_notes || '').trim();
      const isSampleRoute = sampleCommands.has(command);
      const isSampleNotesLabel = notes === jpSampleNotes || notes === enSampleNotes;
      const isBlankSampleNotes = !notes && isSampleRoute;
      if (!isSampleNotesLabel && !isBlankSampleNotes) return;
      const localizedNotes = comboT('sample_notes', active) || (active === 'en' ? enSampleNotes : jpSampleNotes);
      if (combo.combo_notes !== localizedNotes) {
        combo.combo_notes = localizedNotes;
        changed = true;
      }
    });

    if (changed) persist();
  }

  function findLabelCellIndex(row, labels) {
    if (!row || !labels || !labels.length) return -1;
    const cells = Array.from(row.querySelectorAll('td'));
    for (let i = 0; i < cells.length; i += 1) {
      const text = (cells[i].textContent || '').replace(/\s+/g, '').toLowerCase();
      if (!text) continue;
      if (labels.some((label) => text.includes(label))) return i;
    }
    return -1;
  }

  function getActiveControlModeForDefaultCombo() {
    const current = canonicalControlMode(state.controlMode || '');
    if (current === 'modern') return 'modern';
    if (current === 'classic') return 'classic';
    const persisted = canonicalControlMode(loadPersistedComboControlMode());
    return persisted === 'modern' ? 'modern' : 'classic';
  }

  function applyCurrentControlModeToBlankRows(targetMode = '') {
    const mode = canonicalControlMode(targetMode || getActiveControlModeForDefaultCombo());
    if (mode !== 'classic' && mode !== 'modern') return false;
    if (!Array.isArray(state.combos) || !state.combos.length) return false;
    let changed = false;
    state.combos.forEach((combo, rowIndex) => {
      if (!combo || typeof combo !== 'object') return;
      const coreBlank = !String(combo.command || '').trim()
        && !String(combo.buttons || '').trim()
        && !String(combo.combo_notes || '').trim();
      const existing = canonicalControlMode(combo.control_mode || '');
      if (existing && (!coreBlank || existing === mode)) return;
      combo.control_mode = mode;
      changed = true;
      const group = getVisibleGroupForCombo(rowIndex);
      const input = group && group.inputs
        ? group.inputs.control_mode
        : null;
      if (input && 'value' in input) input.value = mode;
    });
    return changed;
  }

  function defaultCombo(useSample = false) {
    const sampleCommand = getSampleCommandForMode();
    const combo = {
      _id: '',
      _autoLocks: {},
      _autoSource: {},
      command: useSample ? sampleCommand : '',
      buttons: useSample ? sampleCommand : '',
      tags: '',
      combo_notes: useSample ? (comboT('sample_notes') || '基本コンボ') : '',
      oki: '',
      extra_notes: '',
      combo_url: '',
      frame_meter: '',
      game_version: '',
      _manual: false,
    };
    FIELD_ORDER.forEach((field) => {
      if (REMOVED_COMBO_FIELDS.includes(field)) return;
      combo[field] = '';
    });
    combo.control_mode = getActiveControlModeForDefaultCombo();
    return combo;
  }

  function getEffectiveControlModeForSample(mode) {
    const current = canonicalControlMode(mode || state.controlMode || '');
    if (current === 'classic' || current === 'modern') return current;
    const persisted = canonicalControlMode(loadPersistedComboControlMode());
    return persisted === 'modern' ? 'modern' : 'classic';
  }

  function getSampleCommandForMode(mode) {
    const activeMode = getEffectiveControlModeForSample(mode);
    return activeMode === 'modern'
      ? 'Jump H > H > 236L'
      : 'Jump HP > HP > 236LP';
  }

  function normalizeSampleRouteSignature(text) {
    return normalizeCanonicalTokenCase(canonicalizeCommandForStorage(String(text || '')))
      .replace(/\s+/g, '')
      .toLowerCase();
  }

  function getSampleRouteSignatures() {
    return new Set([
      normalizeSampleRouteSignature('Jump H > H > 236L'),
      normalizeSampleRouteSignature('Jump HP > HP > 236LP'),
    ]);
  }

  const SAMPLE_ROW_IGNORED_FIELDS = new Set([
    'control_mode',
    'game_version',
    'frame_meter',
    'tags',
    'damage_normal',
    'damage_counter',
    'damage_punish',
    'damage_poison_normal',
    'damage_poison_counter',
    'damage_poison_punish',
    'damage_normal_ca',
    'damage_counter_ca',
    'damage_punish_ca',
    'damage_poison_normal_ca',
    'damage_poison_counter_ca',
    'damage_poison_punish_ca',
    'carry_distance',
    'end_distance',
    'safe_jump',
    'frame_adv',
    'opponent_state',
    'side_switch',
    'drive_efficiency',
  ]);

  function isBlankComboRowForSample(combo) {
    if (!combo || typeof combo !== 'object') return true;
    const coreFields = ['command', 'buttons', 'combo_notes'];
    const extraFields = ['frame_meter', 'game_version', ...FIELD_ORDER]
      .filter((field) => !SAMPLE_ROW_IGNORED_FIELDS.has(field));
    const hasCore = coreFields.some((field) => String(combo[field] || '').trim().length > 0);
    const hasExtra = extraFields.some((field) => String(combo[field] || '').trim().length > 0);
    return !hasCore && !hasExtra;
  }

  function hasSelectedCharacterForCombos() {
    return !!resolveCharacterSlug(state.currentCharacter || getCharacterSlugFromUi());
  }

  function hasStoredComboData(slug) {
    try {
      const raw = localStorage.getItem(getStorageKey(slug));
      const parsed = parseStoredCombos(raw);
      if (!parsed || !Array.isArray(parsed.combos)) return false;
      const activeMode = canonicalControlMode(state.controlMode || '');
      return parsed.combos.some((combo) => {
        if (!combo || typeof combo !== 'object') return false;
        if (isSampleLikeCombo(combo, { ignoreManual: true })) return false;
        if (activeMode) {
          const comboMode = canonicalControlMode(combo.control_mode || '');
          if (comboMode && comboMode !== activeMode) return false;
        }
        if (combo._manual) return true;
        const fields = ['command', 'buttons', 'combo_notes', 'frame_meter', ...FIELD_ORDER];
        return fields.some((field) => String(combo[field] || '').trim().length > 0);
      });
    } catch {
      return false;
    }
  }

  function shouldUseSampleComboForFirstRow() {
    if (!hasSelectedCharacterForCombos()) return false;
    const slug = state.currentCharacter || getCharacterSlugFromUi();
    if (!hasStoredComboData(slug)) return true;
    return false;
  }

  function buildDefaultFirstCombo() {
    return defaultCombo(shouldUseSampleComboForFirstRow());
  }

  function isSampleLikeCombo(combo, options = {}) {
    if (!combo || typeof combo !== 'object') return false;
    const ignoreManual = !!(options && options.ignoreManual);
    if (!ignoreManual && combo._manual) return false;
    const sampleCommands = getSampleRouteSignatures();
    const command = normalizeSampleRouteSignature(combo.command || '');
    if (!sampleCommands.has(command)) return false;
    const notes = String(combo.combo_notes || '').trim();
    const jpSampleNotes = comboT('sample_notes', 'jp') || '基本コンボ';
    const enSampleNotes = comboT('sample_notes', 'en') || 'Basic Combo';
    if (notes && notes !== jpSampleNotes && notes !== enSampleNotes) return false;
    const extraFields = ['frame_meter', 'game_version', ...FIELD_ORDER]
      .filter((field) => !SAMPLE_ROW_IGNORED_FIELDS.has(field));
    return !extraFields.some((field) => String(combo[field] || '').trim().length > 0);
  }

  function isDefaultSampleCombo(combo) {
    return isSampleLikeCombo(combo, { ignoreManual: false });
  }

  function normalizeSampleSuppressionState(raw, modeHint = '') {
    const hinted = getEffectiveControlModeForSample(modeHint);
    if (raw && typeof raw === 'object') {
      return {
        classic: raw.classic === true,
        modern: raw.modern === true,
      };
    }
    if (raw === true) {
      // Legacy boolean payload: treat as mode-scoped when hint is known.
      if (hinted === 'classic') return { classic: true, modern: false };
      if (hinted === 'modern') return { classic: false, modern: true };
      return { classic: true, modern: true };
    }
    return { classic: false, modern: false };
  }

  function compactSampleSuppressionState(flags) {
    const stateFlags = normalizeSampleSuppressionState(flags);
    if (!stateFlags.classic && !stateFlags.modern) return false;
    return stateFlags;
  }

  function isSampleSuppressedForMode(combo, mode = '') {
    const slug = state.currentCharacter || getCharacterSlugFromUi();
    if (!hasStoredComboData(slug)) return false;
    const persisted = getSampleSuppressedFlag(mode, slug);
    if (!combo || typeof combo !== 'object') return persisted;
    const raw = normalizeSampleSuppressionState(combo._sample_disabled, mode);
    const activeMode = getEffectiveControlModeForSample(mode);
    if (activeMode === 'modern') return raw.modern === true || persisted;
    if (activeMode === 'classic') return raw.classic === true || persisted;
    return (raw.classic === true && raw.modern === true) || persisted;
  }

  function setSampleSuppressedForMode(combo, mode = '', suppressed = true) {
    if (!combo || typeof combo !== 'object') return;
    const activeMode = getEffectiveControlModeForSample(mode);
    if (activeMode !== 'classic' && activeMode !== 'modern') {
      combo._sample_disabled = suppressed === true;
      setSampleSuppressedFlag(mode, state.currentCharacter || getCharacterSlugFromUi(), suppressed === true);
      if (suppressed) setSampleSuppressedGlobalFlag(true);
      return;
    }
    const next = normalizeSampleSuppressionState(combo._sample_disabled, mode);
    next[activeMode] = suppressed === true;
    combo._sample_disabled = compactSampleSuppressionState(next);
    setSampleSuppressedFlag(activeMode, state.currentCharacter || getCharacterSlugFromUi(), suppressed === true);
    if (suppressed) setSampleSuppressedGlobalFlag(true);
  }

  function removeTailSamplesForMode(mode) {
    const targetMode = canonicalControlMode(mode || '');
    let changed = false;
    while (state.combos.length > 1) {
      const last = state.combos[state.combos.length - 1];
      if (!last || !isSampleLikeCombo(last, { ignoreManual: true })) break;
      const cMode = canonicalControlMode(last.control_mode || '');
      if (targetMode && cMode !== targetMode) break;
      state.combos.pop();
      changed = true;
    }
    return changed;
  }

  function syncFirstRowSampleForCurrentMode() {
    if (!Array.isArray(state.combos) || !state.combos.length) return false;
    const first = state.combos[0] || defaultCombo();
    const activeMode = getEffectiveControlModeForSample(state.controlMode);
    const suppressedFlags = normalizeSampleSuppressionState(first._sample_disabled, activeMode);
    const sampleSuppressed = isSampleSuppressedForMode(first, state.controlMode);
    if (!shouldUseSampleComboForFirstRow()) {
      let changed = removeTailSamplesForMode(activeMode);
      if (isDefaultSampleCombo(first)) {
        state.combos[0] = defaultCombo();
        return true;
      }
      return changed;
    }
    if (sampleSuppressed && isBlankComboRowForSample(first)) return false;
    const shouldReplace = isBlankComboRowForSample(first)
      || isDefaultSampleCombo(first)
      || isSampleLikeCombo(first, { ignoreManual: true });
    if (shouldReplace) {
      removeTailSamplesForMode(activeMode);
      const sample = defaultCombo(true);
      if (activeMode === 'classic' || activeMode === 'modern') {
        suppressedFlags[activeMode] = false;
      }
      state.combos[0] = {
        ...defaultCombo(),
        ...sample,
        _sample_disabled: compactSampleSuppressionState(suppressedFlags),
      };
      return true;
    }
    const firstMode = canonicalControlMode(first.control_mode || '');
    if (firstMode && firstMode !== activeMode && !sampleSuppressed) {
      const alreadyExists = state.combos.some((c, idx) =>
        idx > 0
        && c
        && isSampleLikeCombo(c, { ignoreManual: true })
        && canonicalControlMode(c.control_mode || '') === activeMode
      );
      if (!alreadyExists) {
        const sample = defaultCombo(true);
        state.combos.push({
          ...defaultCombo(),
          ...sample,
        });
        return true;
      }
    }
    return false;
  }

  function ensureComboAuthoredVersion(combo) {
    if (!combo || typeof combo !== 'object') return;
    if (String(combo.game_version || '').trim()) return;
    combo.game_version = getCurrentFrameVersionForCombo();
  }

  function syncAuthoredVersionInput(row) {
    const idx = Number(row);
    if (!Number.isFinite(idx) || idx < 0) return;
    const group = getVisibleGroupForCombo(idx);
    const combo = state.combos[idx];
    if (!group || !combo) return;
    const select = group.inputs && group.inputs.game_version;
    if (!select || select.tagName !== 'SELECT') return;
    if (!String(select.value || '').trim()) {
      select.value = combo.game_version || '';
    }
  }

  function getCommandWarnings(command, mode) {
    const normalized = canonicalizeCommandForStorage(command || '');
    if (!normalized) return [];
    const warnings = [];
    const modeKey = String(mode || '').toLowerCase();
    const modernMismatch = CLASSIC_ONLY_TOKEN_REGEX.test(normalized);
    const classicMismatch = MODERN_ONLY_TOKEN_REGEX.test(normalized);
    if (modeKey === 'modern' && modernMismatch) {
      warnings.push(comboMsg('warn_modern_mismatch'));
    }
    if (modeKey === 'classic' && classicMismatch) {
      warnings.push(comboMsg('warn_classic_mismatch'));
    }
    const parserUnknown = collectButtonParseUnknowns(normalized);
    if (parserUnknown.length) {
      warnings.push(comboMsg('warn_unknown_notation', { value: parserUnknown.join(' | ') }));
      return warnings;
    }
    const tokenRegex = /(>>|>|-|360|\[\s*\]|\[\d+F?\]|\[\s*\d+\s*(?:H|HIT|HITS|ヒット|段)\s*\]|投げ|4\(タメ\)|2\(タメ\)|\d+(?:LP|MP|HP|LK|MK|HK|SP|Auto|Any|DP|DI|DR|CR|Bomb|Jump|Hold(?:\s*[23]|[23])?|or|PP|KK|[PLMHK]{1,3})|\b(?:LP|MP|HP|LK|MK|HK|SP|Auto|Any|DP|DI|DR|CR|Bomb|Jump|Hold(?:\s*[23]|[23])?|or|PP|KK|[PLMHK]{1,3})\b|[1-9])/gi;
    const rest = normalized
      .replace(tokenRegex, '')
      .replace(/\s+/g, '')
      .replace(/[,+]/g, '');
    // Ignore separator/punctuation leftovers to avoid false positives on valid notation.
    const restCore = rest
      .replace(/[(){}\[\].,:;+/\\'"`~!@#$%^&*_=|<>?-]/g, '')
      .replace(/[↑↓←→↖↗↙↘]/g, '');
    if (/[A-Za-z0-9\u3040-\u30ff\u3400-\u9fff]/.test(restCore)) {
      warnings.push(comboMsg('warn_unknown_notation', { value: restCore }));
    }
    return warnings;
  }

  function getWarningModeForCombo(combo) {
    const explicit = canonicalControlMode(combo && combo.control_mode ? combo.control_mode : '');
    if (explicit === 'classic' || explicit === 'modern') return explicit;
    if (explicit === '両方') return 'both';
    return state.controlMode || 'classic';
  }

  function applyCommandWarningToInput(input, warnings) {
    if (!input) return;
    const hasWarning = Array.isArray(warnings) && warnings.length > 0;
    input.classList.toggle('cmd-warning', hasWarning);
    if (hasWarning) {
      input.dataset.warning = warnings.join(' / ');
      input.title = warnings.join('\n');
    } else {
      delete input.dataset.warning;
      input.removeAttribute('title');
    }
  }

  function refreshCommandWarning(row) {
    const idx = Number(row);
    if (!Number.isFinite(idx) || idx < 0) return;
    const group = getVisibleGroupForCombo(idx);
    const combo = state.combos[idx];
    if (!group || !combo) return;
    const commandInput = group.inputs && group.inputs.command;
    if (!commandInput) return;
    const warnings = getCommandWarnings(combo.command || '', getWarningModeForCombo(combo));
    applyCommandWarningToInput(commandInput, warnings);
  }

  function formatNumberText(value) {
    const raw = String(value == null ? '' : value).replace(/,/g, '').trim();
    if (!raw) return '';
    if (!/^-?\d+(?:\.\d+)?$/.test(raw)) return value;
    const negative = raw.startsWith('-');
    const cleaned = negative ? raw.slice(1) : raw;
    const [intPart, decPart] = cleaned.split('.');
    const formattedInt = Number(intPart).toLocaleString('en-US');
    const formatted = decPart != null && decPart !== ''
      ? `${formattedInt}.${decPart}`
      : formattedInt;
    return negative ? `-${formatted}` : formatted;
  }

  function parseNumericText(value) {
    const raw = String(value == null ? '' : value).replace(/,/g, '').trim();
    if (!raw) return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
  }

  // Some sources use variant asterisk glyphs (or mojibake forms) for footnotes.
  // Treat all of them as "has footnote marker" in frame parsing.
  const FRAME_FOOTNOTE_ASTERISK_RE = /[※*＊﹡∗❊✱✳]|(?:â€»|ï¼Š)/;
  function hasFrameFootnoteAsterisk(value) {
    const text = String(value == null ? '' : value).trim();
    if (!text) return false;
    return FRAME_FOOTNOTE_ASTERISK_RE.test(text);
  }

  function parsePositiveFrameCountFromText(value) {
    const raw = String(value == null ? '' : value).replace(/,/g, '').trim();
    if (!raw) return null;
    const direct = parseNumericText(raw);
    if (direct != null && direct > 0) return direct;
    const matches = raw.match(/-?\d+(?:\.\d+)?/g);
    if (!matches || !matches.length) return null;
    let best = null;
    matches.forEach((token) => {
      const parsed = Number(token);
      if (!Number.isFinite(parsed) || parsed <= 0) return;
      if (best == null || parsed > best) best = parsed;
    });
    return best;
  }

  function parseFirstPositiveFrameCountFromText(value) {
    const raw = String(value == null ? '' : value).replace(/,/g, '').trim();
    if (!raw) return null;
    const direct = parseNumericText(raw);
    if (direct != null && direct > 0) return direct;
    const matches = raw.match(/\d+(?:\.\d+)?/g);
    if (!matches || !matches.length) return null;
    for (let idx = 0; idx < matches.length; idx += 1) {
      const parsed = Number(matches[idx]);
      if (!Number.isFinite(parsed) || parsed <= 0) continue;
      return parsed;
    }
    return null;
  }

  function parseFirstSignedNumberFromText(value) {
    const raw = String(value == null ? '' : value).replace(/,/g, '').trim();
    if (!raw) return null;
    const match = raw.match(/[+-]?\d+(?:\.\d+)?/);
    if (!match) return null;
    const parsed = Number(match[0]);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function parseRecoveryFrameProfile(value) {
    const raw = String(value == null ? '' : value).replace(/,/g, '').trim();
    if (!raw) return null;

    const totalMatch = raw.match(/全体\s*([0-9]+(?:\.[0-9]+)?)/);
    if (totalMatch) {
      const total = Number(totalMatch[1]);
      if (Number.isFinite(total) && total > 0) {
        return {
          hit: total,
          block: total,
          isTotal: true,
          hasDual: false,
        };
      }
    }

    const dualParen = raw.match(/([0-9]+(?:\.[0-9]+)?)\s*[((]\s*([0-9]+(?:\.[0-9]+)?)\s*[))]/);
    if (dualParen) {
      const hit = Number(dualParen[1]);
      const block = Number(dualParen[2]);
      if (Number.isFinite(hit) && hit > 0 && Number.isFinite(block) && block > 0) {
        return {
          hit,
          block,
          isTotal: false,
          hasDual: true,
        };
      }
    }

    const dualSlash = raw.match(/([0-9]+(?:\.[0-9]+)?)\s*\/\s*([0-9]+(?:\.[0-9]+)?)/);
    if (dualSlash) {
      const hit = Number(dualSlash[1]);
      const block = Number(dualSlash[2]);
      if (Number.isFinite(hit) && hit > 0 && Number.isFinite(block) && block > 0) {
        return {
          hit,
          block,
          isTotal: false,
          hasDual: true,
        };
      }
    }

    const single = parseFirstPositiveFrameCountFromText(raw);
    if (single != null && single > 0) {
      return {
        hit: single,
        block: single,
        isTotal: false,
        hasDual: false,
      };
    }
    return null;
  }

  function parseLastActiveFrameFromText(raw) {
    const text = String(raw == null ? '' : raw).trim();
    if (!text || hasFrameFootnoteAsterisk(text)) return null;
    const normalized = text.replace(/[,、]/g, ',');
    const parts = normalized
      .split(/[,+/]/)
      .map((part) => String(part || '').trim())
      .filter(Boolean);
    const source = parts.length ? parts : [normalized];

    let best = null;
    source.forEach((part) => {
      const range = part.match(/(\d+)\s*-\s*(\d+)/);
      if (range) {
        const start = Number(range[1]);
        const end = Number(range[2]);
        if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
          if (best == null || end > best) best = end;
        }
        return;
      }
      const single = parseNumericText(part);
      if (single != null && single > 0) {
        if (best == null || single > best) best = single;
      }
    });

    return best != null && best > 0 ? best : null;
  }

  function parseActiveFrameWindowsFromText(raw) {
    const textRaw = String(raw == null ? '' : raw).trim();
    if (!textRaw || hasFrameFootnoteAsterisk(textRaw) || /着地まで/.test(textRaw)) return [];

    // Some source rows concatenate summary/detail ranges (e.g. "13-3813-15,30-38").
    const normalized = textRaw
      .replace(/[,、]/g, ',')
      .replace(/\s+/g, '')
      .replace(/(\d+)-(\d+)(?=\1-)/g, '$1-$2,');

    const ranges = [];
    const rangeRe = /(\d+)\s*-\s*(\d+)/g;
    let match = null;
    while ((match = rangeRe.exec(normalized)) !== null) {
      const start = Number(match[1]);
      const end = Number(match[2]);
      if (!Number.isFinite(start) || !Number.isFinite(end) || start <= 0 || end < start) continue;
      ranges.push({ start, end });
    }
    if (!ranges.length) return [];

    ranges.sort((a, b) => (a.start - b.start) || (a.end - b.end));

    // Dedupe exact duplicates.
    const deduped = [];
    ranges.forEach((range) => {
      const prev = deduped[deduped.length - 1];
      if (prev && prev.start === range.start && prev.end === range.end) return;
      deduped.push(range);
    });

    if (deduped.length <= 1) return deduped;

    // Drop envelope "summary" ranges when detailed sub-ranges are present.
    const pruned = deduped.filter((range, idx, arr) => {
      const others = arr.filter((_, otherIdx) => otherIdx !== idx);
      if (!others.length) return true;
      const enclosesAll = others.every((item) => item.start >= range.start && item.end <= range.end);
      if (!enclosesAll) return true;
      const len = range.end - range.start + 1;
      const othersLen = others.reduce((sum, item) => sum + (item.end - item.start + 1), 0);
      return !(othersLen > 0 && len > othersLen);
    });

    return pruned.length ? pruned : deduped;
  }

  function resolveEntryExplicitHitRecoveryFrames(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const candidates = [
      entry.recovery_on_hit,
      entry.recovery_on_hit_frames,
      entry.hit_recovery,
      entry.hit_recovery_frames,
      entry.mmdk_recovery_on_hit,
      entry.mmdk_recovery_on_hit_frames,
    ];
    for (let idx = 0; idx < candidates.length; idx += 1) {
      const parsed = parseNumericText(candidates[idx]);
      if (parsed != null && parsed > 0) return parsed;
    }
    return null;
  }

  function resolveEntryDerivedHitRecoveryFromCollision(entry, firstActiveFrame, activeFrames) {
    if (!entry || typeof entry !== 'object') return null;
    const hits = Array.isArray(entry.mmdk_hits) ? entry.mmdk_hits : [];
    if (!hits.length) return null;

    let firstCollisionStart = null;
    hits.forEach((hit) => {
      if (!hit || typeof hit !== 'object') return;
      const start = parseNumericText(hit.start_frame);
      if (start == null || start <= 0) return;
      if (firstCollisionStart == null || start < firstCollisionStart) {
        firstCollisionStart = start;
      }
    });
    if (firstCollisionStart == null || firstCollisionStart <= 0) return null;

    const activeEndFromText = parseLastActiveFrameFromText(entry.active);
    const fallbackActiveEnd = (
      firstActiveFrame != null
      && firstActiveFrame > 0
      && activeFrames != null
      && activeFrames > 0
    )
      ? (firstActiveFrame + activeFrames - 1)
      : null;
    const activeEnd = activeEndFromText != null && activeEndFromText > 0
      ? activeEndFromText
      : fallbackActiveEnd;
    if (activeEnd == null || activeEnd <= 0) return null;

    const derived = firstCollisionStart - activeEnd;
    if (!Number.isFinite(derived) || derived <= 0) return null;
    // Guardrail against obviously bad parses.
    if (derived > 600) return null;
    return derived;
  }

  function resolveEntrySuperLikeRecoveryFrames(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const sourceKey = String(entry.mmdk_source_key || entry.mmdk_action_name || '')
      .toUpperCase()
      .replace(/\s+/g, '');
    const actionClass = getCalcEntryActionClass(entry);
    const isSuperLike = actionClass === 'super' || /^SAA_|^CAA_/.test(sourceKey);
    if (!isSuperLike) return null;
    const total = parseNumericText(entry.total_frames);
    const startup = parseFirstPositiveFrameCountFromText(entry.startup);
    if (!(total > 0) || !(startup > 0) || total <= startup) return null;
    const derived = total - startup;
    if (!Number.isFinite(derived) || derived <= 0) return null;
    return derived;
  }

  function resolveEntryRecoveryProfile(entry, firstActiveFrame, activeFrames) {
    const superLikeRecovery = resolveEntrySuperLikeRecoveryFrames(entry);
    const fromCsv = parseRecoveryFrameProfile(entry && entry.recovery);
    if (fromCsv && fromCsv.hit != null && fromCsv.hit > 0) {
      const adjustedHit = (
        superLikeRecovery != null
        && superLikeRecovery > fromCsv.hit
      ) ? superLikeRecovery : fromCsv.hit;
      return {
        ...fromCsv,
        hit: adjustedHit,
        source: adjustedHit !== fromCsv.hit ? 'csv+super-total' : 'csv',
      };
    }

    const explicitHit = resolveEntryExplicitHitRecoveryFrames(entry);
    if (explicitHit != null && explicitHit > 0) {
      const adjustedHit = (
        superLikeRecovery != null
        && superLikeRecovery > explicitHit
      ) ? superLikeRecovery : explicitHit;
      return {
        hit: adjustedHit,
        block: null,
        isTotal: false,
        hasDual: false,
        source: adjustedHit !== explicitHit ? 'entry+super-total' : 'entry',
      };
    }

    const derivedHit = resolveEntryDerivedHitRecoveryFromCollision(entry, firstActiveFrame, activeFrames);
    if (derivedHit != null && derivedHit > 0) {
      const adjustedHit = (
        superLikeRecovery != null
        && superLikeRecovery > derivedHit
      ) ? superLikeRecovery : derivedHit;
      return {
        hit: adjustedHit,
        block: null,
        isTotal: false,
        hasDual: false,
        source: adjustedHit !== derivedHit ? 'collision+super-total' : 'collision-derived',
      };
    }
    if (superLikeRecovery != null && superLikeRecovery > 0) {
      return {
        hit: superLikeRecovery,
        block: null,
        isTotal: false,
        hasDual: false,
        source: 'super-total',
      };
    }
    return null;
  }

  function entryHasMultipleHitWindows(entry) {
    if (!entry || typeof entry !== 'object') return false;
    const textWindows = parseActiveFrameWindowsFromText(entry.active);
    if (textWindows.length > 1) return true;
    const hits = Array.isArray(entry.mmdk_hits) ? entry.mmdk_hits : [];
    if (!hits.length) return false;
    const windows = hits
      .map((hit) => ({
        start: parseNumericText(hit && hit.start_frame),
        end: parseNumericText(hit && hit.end_frame),
      }))
      .filter((range) => (
        range.start != null
        && range.end != null
        && range.start > 0
        && range.end >= range.start
      ))
      .sort((a, b) => (a.start - b.start) || (a.end - b.end));
    if (!windows.length) return false;
    let mergedCount = 0;
    let current = null;
    windows.forEach((window) => {
      if (!current) {
        current = { ...window };
        mergedCount += 1;
        return;
      }
      if (window.start <= current.end + 1) {
        if (window.end > current.end) current.end = window.end;
        return;
      }
      current = { ...window };
      mergedCount += 1;
    });
    return mergedCount > 1;
  }

  function normalizeCalcTokenKey(value) {
    let token = String(value || '').trim();
    if (!token) return '';
    token = token
      .replace(/\u00a0/g, ' ')
      .replace(/[,、]/g, ',')
      .replace(/\s+/g, '')
      .replace(/,/g, '')
      .replace(/\+/g, '');
    token = token.replace(/throw/gi, '投げ');
    // Accept compact modern shorthand where Auto appears before direction.
    // Example: "Auto2SP" -> "2AUTOSP".
    token = token.replace(
      /^AUTO([1-9])((?:LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H|SP|AUTO(?:L|M|H)?|ANY))$/i,
      (_, dir = '', atk = '') => `${dir}AUTO${atk}`,
    );
    return token.toUpperCase();
  }

  function normalizeCommandSegmentForCalc(segment) {
    const source = String(segment || '').split(/\bor\b/i)[0].trim();
    if (!source) return '';
    let token = normalizeCalcTokenKey(
      String(source)
        .replace(/__CALC_VAR_HYPHEN__/g, '-')
        // Strip trailing English-only parenthetical annotations (e.g. "(Target Combo)", "(TC)")
        // but preserve Japanese charge notation like "4(タメ)" which uses non-ASCII characters.
        .replace(/\s*\([A-Za-z][A-Za-z\s]+\)/g, ''),
    );
    if (!token) return '';
    // Normalize jump shorthand (e.g. 8HP -> JUMPHP).
    if (/^8(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H|AUTO(?:L|M|H)?|SP|ANY)$/.test(token)) {
      token = `JUMP${token.slice(1)}`;
    }
    return token;
  }

  function logSlowPath(scope, startedAt, thresholdMs, details = '') {
    if (!PERF_ENABLED || typeof performance === 'undefined') return;
    const start = Number(startedAt);
    if (!Number.isFinite(start) || start <= 0) return;
    const elapsed = performance.now() - start;
    if (!Number.isFinite(elapsed) || elapsed < Math.max(0, Number(thresholdMs) || 0)) return;
    // eslint-disable-next-line no-console
    console.info(`[LM PERF:SLOW:${scope}] ${elapsed.toFixed(1)}ms${details ? ` ${details}` : ''}`);
  }

  function parseBracketDelayFrames(text) {
    const source = String(text || '').trim();
    if (!source) return 0;
    const match = source.match(/\[\s*(\d+(?:\.\d+)?)\s*(?:F)?\s*\]/i);
    const raw = match ? Number(match[1]) : 0;
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    return Math.floor(raw);
  }

  function parseBracketHitCount(text) {
    const source = String(text || '').trim();
    if (!source) return 0;
    const match = source.match(/\[\s*(\d+)\s*(?:H|HIT|HITS|ヒット|段)\s*\]/i);
    const raw = match ? Number(match[1]) : 0;
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    return Math.floor(raw);
  }

  function isSupportedBracketMetaToken(token) {
    const source = String(token || '').trim();
    if (!source) return false;
    if (/^\[\s*\]$/.test(source)) return true;
    if (/^\[\s*\d+(?:\.\d+)?\s*(?:F)?\s*\]$/i.test(source)) return true;
    if (/^\[\s*\d+\s*(?:H|HIT|HITS|ヒット|段)\s*\]$/i.test(source)) return true;
    return false;
  }

  function stripSupportedBracketMetaTokens(text) {
    return String(text || '')
      .replace(/\[\s*\d+(?:\.\d+)?\s*(?:F)?\s*\]/ig, ' ')
      .replace(/\[\s*\d+\s*(?:H|HIT|HITS|ヒット|段)\s*\]/ig, ' ')
      .replace(/\[\s*\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normalizeBracketHitTokenLabel(token) {
    const count = parseBracketHitCount(token);
    if (!(count > 0)) return String(token || '').trim();
    return `[${count} Hit]`;
  }

  function parseCalcStepDescriptor(segment) {
    const source = String(segment || '').split(/\bor\b/i)[0].trim();
    if (!source) return null;
    const cancelDelayFrames = parseBracketDelayFrames(source);
    const cancelHitCount = parseBracketHitCount(source);
    const sourceWithoutMeta = stripSupportedBracketMetaTokens(source);
    const stepToken = normalizeCommandSegmentForCalc(sourceWithoutMeta);
    if (!stepToken) return null;
    return {
      stepToken,
      cancelDelayFrames,
      cancelHitCount,
      linkDelayFrames: 0,
    };
  }

  function normalizeCalcCommandText(command) {
    const DOUBLE_ARROW_PLACEHOLDER = '__CALC_DBL_ARROW__';
    const VARIANT_HYPHEN_PLACEHOLDER = '__CALC_VAR_HYPHEN__';
    return String(command || '')
      // Preserve variant suffixes embedded in motion tokens (e.g. 214214M-4, 214214M-4HOLD2).
      // Negative lookahead prevents matching when the digit is followed by a button token
      // (e.g. "214L - 6 Any" — "6" is a directional for a follow-up, not a variant number).
      .replace(
        /((?:\d{3,})(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H|SP|AUTO|ANY))\s*-\s*([1-9](?:HOLD[23])?)(?!\s*(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H|SP|AUTO|ANY))/gi,
        (_, head = '', tail = '') => `${head}${VARIANT_HYPHEN_PLACEHOLDER}${tail}`,
      )
      .replace(/\u00a0/g, ' ')
      .replace(/\s*>>\s*/g, ` ${DOUBLE_ARROW_PLACEHOLDER} `)
      .replace(/\s*>\s*/g, ' > ')
      .replace(/\s*-\s*/g, ' - ')
      .replace(new RegExp(DOUBLE_ARROW_PLACEHOLDER, 'g'), '>>')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isDriveRushStepToken(stepToken) {
    const token = normalizeCalcTokenKey(stepToken);
    return token === 'DR' || token === 'CR';
  }

  function isDriveRushCancelStepToken(stepToken) {
    return normalizeCalcTokenKey(stepToken) === 'CR';
  }

  function isDriveRushSourceKey(sourceKey) {
    const key = String(sourceKey || '').toUpperCase().replace(/\s+/g, '');
    if (!key) return false;
    return /^(?:ATK_CTA_DASH(?:\(\d+\))?|DRIVE_RUSH(?:\(\d+\))?)$/.test(key);
  }

  function isDriveRushEntry(entry, stepToken = '') {
    if (isDriveRushStepToken(stepToken)) return true;
    if (!entry || typeof entry !== 'object') return false;
    if (isDriveRushSourceKey(entry.mmdk_source_key || entry.mmdk_action_name || '')) return true;
    const blob = [
      entry.move_name_jp,
      entry.move_name_en,
      entry.move_name,
      entry.command_name_jp,
      entry.command_name_en,
    ]
      .map((value) => String(value || ''))
      .join(' ')
      .replace(/\s+/g, '')
      .toUpperCase();
    return /ドライブラッシュ|DRIVERUSH/.test(blob);
  }

  function resolveDriveRushEarliestCancelFrame(entry, stepToken = '') {
    const total = resolveEntryTotalFrames(entry, resolveEntryFirstActiveFrame(entry));
    const totalFrames = Math.max(1, Number(total) || 1);
    const note = String(entry && entry.note ? entry.note : '');

    let fromNote = null;
    const attackCancelRe = /(\d{1,3})\s*F(?:目)?\s*から[^。\n]{0,48}(?:攻撃行動|通常技|打撃|ATTACK)[^。\n]{0,24}キャンセル可/i;
    const genericCancelRe = /(\d{1,3})\s*F(?:目)?\s*から[^。\n]{0,48}キャンセル可/i;
    const attackMatch = note.match(attackCancelRe);
    if (attackMatch) {
      const parsed = Number(attackMatch[1]);
      if (Number.isFinite(parsed) && parsed > 0) fromNote = parsed;
    }
    if (fromNote == null) {
      const genericMatch = note.match(genericCancelRe);
      if (genericMatch) {
        const parsed = Number(genericMatch[1]);
        if (Number.isFinite(parsed) && parsed > 0) fromNote = parsed;
      }
    }

    const fallback = FRAME_METER_DRIVE_RUSH_EARLIEST_CANCEL_FALLBACK;
    // Frame meter displays pre-active timing.
    // For DR notes like "10F目から攻撃行動にキャンセル可", visible pre-active
    // startup aligns to 8F in-game usage.
    const raw = fromNote != null
      ? Math.max(1, fromNote - 2)
      : fallback;
    const resolved = Math.max(1, Math.floor(raw));
    return Math.min(totalFrames, resolved);
  }

  function commandToCalcStepDescriptors(command) {
    const normalized = canonicalizeCommandForStorage(
      normalizeDisplayCommandInput(command || '', { applyUnknownRules: false }),
    );
    const source = normalizeCalcCommandText(normalized || '');
    if (!source) return [];

    if (/(?:>>|>|-)/.test(source)) {
      const parts = source
        .split(/\s*(>>|>|-)\s*/)
        .map((part) => String(part || '').trim())
        .filter(Boolean);
      const descriptors = [];
      for (let i = 0; i < parts.length; i += 1) {
        const part = parts[i];
        if (part === '>' || part === '>>' || part === '-') continue;
        const delayOnlyFrames = parseBracketDelayFrames(part);
        const hitOnlyCount = parseBracketHitCount(part);
        const partWithoutMeta = stripSupportedBracketMetaTokens(part);
        if (!partWithoutMeta && (delayOnlyFrames > 0 || hitOnlyCount > 0)) {
          if (descriptors.length) {
            const prev = descriptors[descriptors.length - 1];
            prev.linkDelayFrames = Math.max(0, Number(prev.linkDelayFrames) || 0) + delayOnlyFrames;
            if (hitOnlyCount > 0) prev.cancelHitCount = hitOnlyCount;
          }
          continue;
        }
        const descriptor = parseCalcStepDescriptor(part);
        if (!descriptor) continue;
        descriptor.displayText = stripSupportedBracketMetaTokens(String(part || '').split(/\bor\b/i)[0].trim());
        const nextPart = parts[i + 1];
        descriptor.separatorToNext = (nextPart === '>' || nextPart === '>>' || nextPart === '-')
          ? nextPart
          : '';
        descriptors.push(descriptor);
      }
      if (descriptors.length) return descriptors;
    }

    // Split glued modern auto steps (e.g. "2AUTO SP", "2AutoMK") so digit+AUTO+attack matches calc (2AutoSP / 2AUTOSP).
    const rawTokens = source.split(/\s+/).map((v) => String(v || '').trim()).filter(Boolean)
      .flatMap((t) => {
        const s = String(t || '').trim();
        if (!s) return [];
        const atk = '(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H|SP|ANY)';
        const gluedStep = new RegExp(`^([1-9])auto(${atk})$`, 'i').exec(s);
        if (gluedStep) return [`${gluedStep[1]}Auto${gluedStep[2]}`];
        const gluedPrefix = /^([1-9])auto$/i.exec(s);
        if (gluedPrefix) return [gluedPrefix[1], 'AUTO'];
        return [s];
      });
    const isAttackToken = (value) => /^(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H|SP|AUTO|ANY)$/i.test(value);
    const isDirectionalAttackToken = (value) => /^(?:[1-9](?:LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H|SP|AUTO(?:L|M|H)?|ANY))$/i.test(value);
    const isMetaToken = (value) => isSupportedBracketMetaToken(value);
    const out = [];
    let i = 0;
    while (i < rawTokens.length) {
      const current = rawTokens[i];
      if (!current || /^(?:>|>>|-|or)$/i.test(current)) {
        i += 1;
        continue;
      }
      if (isMetaToken(current)) {
        i += 1;
        continue;
      }
      const next = rawTokens[i + 1] || '';
      let combined = current;
      if (/^jump$/i.test(current) && next) {
        combined = `Jump${next}`;
        i += 2;
      } else if (/^sa$/i.test(current) && /^[123]$/.test(next)) {
        combined = `SA${next}`;
        i += 2;
      } else if (/^auto$/i.test(current) && isDirectionalAttackToken(next)) {
        const autoDirectional = String(next).match(/^([1-9])(.*)$/i);
        if (autoDirectional) {
          combined = `${autoDirectional[1]}Auto${autoDirectional[2]}`;
          i += 2;
        } else {
          i += 1;
        }
      } else if (/^auto$/i.test(current) && isAttackToken(next)) {
        combined = `Auto${next}`;
        i += 2;
      } else if (
        /^\d+$/.test(current)
        && /^auto$/i.test(next)
        && isAttackToken(rawTokens[i + 2] || '')
      ) {
        // e.g. "2 auto SP" → 2AutoSP (avoid digit+attack wrongly eating "auto" as an attack token)
        combined = `${current}Auto${rawTokens[i + 2]}`;
        i += 3;
        const next2 = rawTokens[i] || '';
        if (next2 && isAttackToken(next2)) {
          combined = `${combined}${next2}`;
          i += 1;
        }
      } else if (/^\d+$/.test(current) && isAttackToken(next) && !/^auto$/i.test(next)) {
        combined = `${current}${next}`;
        i += 2;
        // Double-button input: "214 Any Any" → "214ANYANY", "214 P P" → "214PP"
        const next2 = rawTokens[i] || '';
        if (next2 && isAttackToken(next2)) {
          combined = `${combined}${next2}`;
          i += 1;
        }
      } else {
        i += 1;
      }
      // Spaced Hold suffix belongs to the previous step (236L Hold3),
      // not a separate calc step. Also accept Hold 3 split form.
      if (/^hold[23]?$/i.test(rawTokens[i] || '')) {
        const holdToken = rawTokens[i];
        combined = `${combined} ${holdToken.charAt(0).toUpperCase()}${holdToken.slice(1).toLowerCase()}`;
        i += 1;
        if (/ Hold$/i.test(combined) && /^[23]$/.test(rawTokens[i] || '')) {
          combined = `${combined}${rawTokens[i]}`;
          i += 1;
        }
      }
      while (i < rawTokens.length && isMetaToken(rawTokens[i])) {
        combined = `${combined} ${rawTokens[i]}`;
        i += 1;
      }
      const descriptor = parseCalcStepDescriptor(combined);
      if (descriptor) {
        descriptor.displayText = stripSupportedBracketMetaTokens(String(combined || '').split(/\bor\b/i)[0].trim());
        descriptor.separatorToNext = '';
        out.push(descriptor);
      }
    }
    for (let idx = 0; idx < out.length - 1; idx += 1) {
      if (!out[idx].separatorToNext) out[idx].separatorToNext = '-';
    }
    return out;
  }

  function commandToCalcStepTokens(command) {
    return commandToCalcStepDescriptors(command).map((step) => step.stepToken).filter(Boolean);
  }

  function getComboCalcCharacterSlug() {
    const resolved = resolveCharacterSlug(getCharacterSlugFromUi() || state.currentCharacter || '');
    return String(resolved || '').trim();
  }

  function normalizeVsCharacterBucket(value) {
    const raw = String(value == null ? '' : value).trim();
    const normalized = raw.toLowerCase();
    if (!normalized || normalized === '-' || normalized === 'all' || raw === '全キャラ') return '-';
    if (raw === 'ザンギエフ' || normalized === 'zangief') return 'zangief';
    if (raw === 'デカキャラのみ' || normalized === 'big' || normalized === 'big_only') return 'big';
    if (raw === 'デカキャラ以外' || normalized === 'non-big' || normalized === 'non_big' || normalized === 'no_big') {
      return 'non_big';
    }
    return '-';
  }

  function normalizeVsCharacterValue(value) {
    const bucket = normalizeVsCharacterBucket(value);
    if (bucket === 'non_big') return 'デカキャラ以外';
    if (bucket === 'big') return 'デカキャラのみ';
    if (bucket === 'zangief') return 'ザンギエフ';
    return '';
  }

  function normalizePositionDistanceBucket(value) {
    const raw = String(value == null ? '' : value).trim();
    if (raw === '壁付近') return 'near_wall';
    if (raw === '逆壁') return 'reverse_wall';
    if (raw === '端端') return 'far_wall';
    if (raw === '壁') return 'wall';
    if (raw === '地上' || raw === '空中') return 'default';
    return 'default';
  }

  function estimateTipStartVsDistance(combo, timeline, closeDistance, postCap) {
    void combo;
    let hintDelta = null;
    const steps = timeline && Array.isArray(timeline.resolvedSteps) ? timeline.resolvedSteps : [];
    if (steps.length) {
      const firstEntry = steps[0] && steps[0].entry ? steps[0].entry : null;
      if (firstEntry) {
        const firstHint = parseNumericText(
          firstEntry.mmdk_distance_target_move_x_first != null
            ? firstEntry.mmdk_distance_target_move_x_first
            : firstEntry.mmdk_target_move_x_first,
        );
        const sumHint = parseNumericText(
          firstEntry.mmdk_distance_target_move_x_sum != null
            ? firstEntry.mmdk_distance_target_move_x_sum
            : (
              (
                Array.isArray(firstEntry.mmdk_hit_followup_source_keys)
                && firstEntry.mmdk_hit_followup_source_keys.length > 0
                && (
                  /_START/.test(String(firstEntry.mmdk_source_key || firstEntry.mmdk_action_name || '').toUpperCase())
                  || getCalcEntryActionClass(firstEntry) === 'super'
                )
              )
                && firstEntry.mmdk_combined_target_move_x_sum != null
                ? firstEntry.mmdk_combined_target_move_x_sum
                : firstEntry.mmdk_target_move_x_sum
            ),
        );
        if (firstHint != null && firstHint > 0) {
          hintDelta = firstHint;
        } else if (sumHint != null && sumHint > 0) {
          hintDelta = sumHint * 0.5;
        }
      }
    }
    let delta = hintDelta != null ? hintDelta : DEFAULT_TIP_DISTANCE_DELTA_VS;
    if (!Number.isFinite(delta) || delta <= 0) delta = DEFAULT_TIP_DISTANCE_DELTA_VS;
    delta = Math.max(20, Math.min(220, delta));
    let tipVs = closeDistance + delta;
    if (Number.isFinite(postCap) && postCap > 0) tipVs = Math.min(tipVs, postCap);
    if (!Number.isFinite(tipVs) || tipVs < closeDistance) tipVs = closeDistance;
    return tipVs;
  }

  function resolveStartVsDistanceForCombo(combo, timeline, closeDistance, postCap, positionBucket) {
    if (positionBucket === 'far_wall') return FAR_WALL_START_VS;
    const distanceLabel = String(combo && combo.distance ? combo.distance : '').trim();
    if (distanceLabel === '密着') return closeDistance;
    const tipVs = estimateTipStartVsDistance(combo, timeline, closeDistance, postCap);
    if (distanceLabel === 'å…ˆ端') return tipVs;
    if (!distanceLabel || distanceLabel === '-') {
      return closeDistance + ((tipVs - closeDistance) * 0.5);
    }
    return closeDistance;
  }

  function getSelfCharacterWidthProfile() {
    const slug = getComboCalcCharacterSlug();
    const profiles = comboCalcIndexData
      && typeof comboCalcIndexData === 'object'
      && comboCalcIndexData.character_width_profile_vs
      && typeof comboCalcIndexData.character_width_profile_vs === 'object'
      ? comboCalcIndexData.character_width_profile_vs
      : null;
    const source = (profiles && slug && typeof profiles[slug] === 'object')
      ? profiles[slug]
      : null;
    const frontRaw = parseNumericText(source && source.front_vs != null ? source.front_vs : '');
    const backRaw = parseNumericText(source && source.back_vs != null ? source.back_vs : '');
    const frontVs = Number.isFinite(frontRaw) && frontRaw > 0 ? frontRaw : 35;
    const backVs = Number.isFinite(backRaw) && backRaw > 0 ? backRaw : 35;
    return { frontVs, backVs };
  }

