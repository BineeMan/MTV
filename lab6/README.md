# HW6. Логика Хоара и слабые предусловия

## 1. absQuotient

```funny
absQuotient(x: int, d: int)
  requires x >= -2147483647 and d > 0
  returns q: int
  ensures q >= 0 and ((x >= 0 and q == x / d) or (x < 0 and q == (-x) / d))
  uses ax: int
{
  if (x >= 0) ax = x; else ax = -x;
  assert ax >= 0 and d != 0;
  q = ax / d;
}

```

**Спецификация.**

* `P ≡ x ≥ −2³¹ + 1 ∧ d > 0`.
* `Q ≡ q ≥ 0 ∧ ((x ≥ 0 ∧ q = x / d) ∨ (x < 0 ∧ q = (−x) / d))`.

**Определённость.**

* Унарный минус `-x` не переполняет 32-битный знаковый `int` при `D ≡ x ≠ −2³¹`.
* Деление `ax / d` определено при `d ≠ 0`.

**Вычисление wp.**

1. Присваивание `q = ax / d;`:
`wp₁ = wp(q = ax / d, Q) = (d ≠ 0) ∧ (ax / d ≥ 0) ∧ ((x ≥ 0 ∧ ax / d = x / d) ∨ (x < 0 ∧ ax / d = (−x) / d))`.
2. Утверждение `assert ax >= 0 and d != 0;`:
`wp₂ = wp(assert (ax ≥ 0 ∧ d ≠ 0), ·) = (ax ≥ 0) ∧ (d ≠ 0) ∧ wp₁`.
3. Ветка `then`:
`wp_then = wp(ax = x, wp₂) = wp₂[ax/x] = (x ≥ 0) ∧ (d ≠ 0) ∧ (x / d ≥ 0) ∧ ((x ≥ 0 ∧ x / d = x / d) ∨ (x < 0 ∧ x / d = (−x) / d))`.
4. Ветка `else`:
`wp_else = wp(ax = -x, wp₂) = D ∧ wp₂[ax/−x] = D ∧ (−x ≥ 0) ∧ (d ≠ 0) ∧ ((−x) / d ≥ 0) ∧ ((x ≥ 0 ∧ (−x) / d = x / d) ∨ (x < 0 ∧ (−x) / d = (−x) / d))`.
5. Ветвление:
`wp = (x ≥ 0 → wp_then) ∧ (x < 0 → wp_else)`.

**Проверка `P ⇒ wp`.**

Из `P` имеем `x ≥ −2³¹ + 1` (значит `D` истинно) и `d > 0` (значит `d ≠ 0`).

* Если `x ≥ 0`: из `x ≥ 0` и `d > 0` следует `x / d ≥ 0`, а первый дизъюнкт `(x ≥ 0 ∧ x / d = x / d)` истинен. Значит, `wp_then` выполняется. ✔
* Если `x < 0`: тогда `−x > 0 ≥ 0`, при `d > 0` получаем `(−x) / d ≥ 0`, а второй дизъюнкт `(x < 0 ∧ (−x) / d = (−x) / d)` истинен. Значит, `wp_else` выполняется. ✔

**Роль предусловия.** Без ограничения `x ≥ −2³¹ + 1` вход `x = −2³¹` при рантайм-исполнении даёт `ax = −x = −2³¹ < 0` из-за переполнения по модулю `2³²`, нарушая `assert` и постусловие `Q`.

## 2. linearSearch

```funny
linearSearch(a: int[], key: int)
  requires true
  returns idx: int
  ensures (0 <= idx and idx < length(a) and a[idx] == key
           and forall(k: int | not (0 <= k and k < idx) or a[k] != key))
       or (idx == -1 and forall(k: int | not (0 <= k and k < length(a)) or a[k] != key))
  uses i: int
{
  i = 0;
  idx = -1;
  while (i < length(a) and idx == -1)
    invariant 0 <= i and i <= length(a)
      and (not (idx == -1) or forall(k: int | not (0 <= k and k < i) or a[k] != key))
      and (idx == -1 or (0 <= idx and idx < i and a[idx] == key
                         and forall(k: int | not (0 <= k and k < idx) or a[k] != key)))
  {
    if (a[i] == key) idx = i;
    i = i + 1;
  }
}

```

**Спецификация.** `n = length(a)`.

* `P ≡ true`.
* `Q ≡ (0 ≤ idx < n ∧ a[idx] = key ∧ (∀k. 0 ≤ k < idx → a[k] ≠ key)) ∨ (idx = −1 ∧ (∀k. 0 ≤ k < n → a[k] ≠ key))`.
* `I ≡ 0 ≤ i ≤ n ∧ (idx = −1 → ∀k. 0 ≤ k < i → a[k] ≠ key) ∧ (idx ≠ −1 → 0 ≤ idx < i ∧ a[idx] = key ∧ ∀k. 0 ≤ k < idx → a[k] ≠ key)`.
* `V = n − i`.
* `B ≡ i < n ∧ idx = −1`.

**Определённость.**

Каждое обращение `a[e]` даёт `def = 0 ≤ e < n`.

* `a[i]` в цикле: `0 ≤ i < n` следует из `0 ≤ i` (в `I`) и `i < n` (условие цикла `B`). ✔

**Вычисление wp тела цикла относительно `I`.**

1. `wp(i = i + 1, I) = I[i/i + 1]`. Обозначим это `I₁(idx)`.
2. `wp(if (a[i] == key) idx = i;, I₁) = def(a[i]) ∧ (a[i] = key → I₁[idx/i]) ∧ (a[i] ≠ key → I₁(idx))`.

**Три условия инварианта.**

1. **Инициализация** `P ⇒ wp(i = 0; idx = -1, I)`:
`wp(i = 0; idx = -1, I) = 0 ≤ 0 ≤ n ∧ (∀k. 0 ≤ k < 0 → a[k] ≠ key)`.
* `0 ≤ n` выполняется для любого массива (включая пустой `n = 0`).
* Диапазон `0 ≤ k < 0` пуст, квантор истинен. ✔


2. **Сохранение** `I ∧ i < n ∧ idx = −1 ⇒ wp(тело, I)`:
* `def(a[i])` — проверено выше. Из `I` и `idx = −1` имеем `∀k. 0 ≤ k < i → a[k] ≠ key`.
* **Ветка `a[i] = key`.** Проверяем `I₁[idx/i]`: `0 ≤ i + 1 ≤ n` следует из `0 ≤ i < n`. Новое значение `idx' = i ≠ −1`, при этом `0 ≤ idx' < i + 1`, `a[idx'] = a[i] = key`, а для `0 ≤ k < idx' = i` имеем `a[k] ≠ key` из `I`. ✔
* **Ветка `a[i] ≠ key`.** Проверяем `I₁(−1)`: `0 ≤ i + 1 ≤ n` выполнено; для `k < i` имеем `a[k] ≠ key` из `I`, для `k = i` — из условия ветки `a[i] ≠ key`. ✔


3. **Выход** `I ∧ ¬(i < n ∧ idx = −1) ⇒ Q`:
Отрицание `¬B ≡ i ≥ n ∨ idx ≠ −1`.
* Если `idx ≠ −1`: из `I` следует `0 ≤ idx < i ≤ n`, `a[idx] = key` и `∀k. 0 ≤ k < idx → a[k] ≠ key` — первый дизъюнкт `Q`. ✔
* Если `idx = −1`: тогда `i ≥ n`, в сочетании с `i ≤ n` из `I` получаем `i = n`; из `I` следует `∀k. 0 ≤ k < n → a[k] ≠ key` — второй дизъюнкт `Q`. ✔



**Завершение.**

* `I ∧ B ⇒ n − i > 0` (так как `i < n`). ✔
* Тело уменьшает `V` ровно на 1: `V' = n − (i + 1) = V − 1 < V`. ✔
* `V ≥ 0` следует из `i ≤ n` в `I`. ✔

## 3. prefixWithMarker

```funny
prefixWithMarker(n: int, idx: int, marker: int)
  requires n >= 0 and idx >= n
  returns res: int[]
  ensures length(res) == idx + 1
      and forall(k: int | not (0 <= k and k < n) or res[k] == 1)
      and forall(k: int | not (n <= k and k < idx) or res[k] == 0)
      and res[idx] == marker
  uses i: int
{
  i = 0;
  while (i < n)
    invariant 0 <= i and i <= n
      and length(res) == i
      and forall(k: int | not (0 <= k and k < i) or res[k] == 1)
  {
    res[i] = 1;
    i = i + 1;
  }
  assume length(res) == n and idx >= n;
  res[idx] = marker;
}

```

**Спецификация.**

* `P ≡ n ≥ 0 ∧ idx ≥ n` (при входе в функцию `res = []`, то есть `length(res) = 0`).
* `Q ≡ length(res) = idx + 1 ∧ (∀k. 0 ≤ k < n → res[k] = 1) ∧ (∀k. n ≤ k < idx → res[k] = 0) ∧ res[idx] = marker`.
* `I ≡ 0 ≤ i ≤ n ∧ length(res) = i ∧ (∀k. 0 ≤ k < i → res[k] = 1)`.
* `V = n − i`.
* `B ≡ i < n`.

**Определённость и семантика `a[i] = v`.**

В языке Funny запись `a[i] = v` обессахаривается в `a = set(a, i, v)`:

* условие определённости: `def(a[i] = v) ≡ i ≥ 0`;
* длина: `length(set(a, i, v)) = max(length(a), i + 1)`;
* элементы (`select`/`store`): `set(a, i, v)[i] = v`, при `0 ≤ k < length(a)` (`k ≠ i`) сохраняется `a[k]`, при `length(a) ≤ k < i` заполняется нулями (`0`).

**Вычисление wp постцикловой части.**

1. `wp₁ = wp(res[idx] = marker, Q) = (idx ≥ 0) ∧ Q[res/set(res, idx, marker)]`.
2. `wp_after = wp(assume (length(res) = n ∧ idx ≥ n), wp₁) = (length(res) = n ∧ idx ≥ n) → wp₁`.

**Три условия инварианта.**

1. **Инициализация** `P ⇒ wp(i = 0, I)`:
При `length(res) = 0` и `i = 0` имеем `0 ≤ 0 ≤ n ∧ 0 = 0 ∧ (∀k. 0 ≤ k < 0 → res[k] = 1)` — следует из `n ≥ 0`. ✔
2. **Сохранение** `I ∧ i < n ⇒ wp(res[i] = 1; i = i + 1, I)`:
* `wp(i = i + 1, I) = 0 ≤ i + 1 ≤ n ∧ length(res) = i + 1 ∧ (∀k. 0 ≤ k < i + 1 → res[k] = 1)`.
* `wp(res[i] = 1, ·) = (i ≥ 0) ∧ (0 ≤ i + 1 ≤ n) ∧ (max(length(res), i + 1) = i + 1) ∧ (∀k. 0 ≤ k < i + 1 → set(res, i, 1)[k] = 1)`.
* Из `I ∧ i < n` имеем `i ≥ 0`, `i + 1 ≤ n` и `length(res) = i`, поэтому `max(i, i + 1) = i + 1`. Для `k < i` по `select`/`store` сохраняется `res[k] = 1`, а для `k = i` записывается `1`. ✔


3. **Выход** `I ∧ ¬(i < n) ⇒ wp_after`:
Из `i ≤ n` и `i ≥ n` получаем `i = n`, откуда `length(res) = n` и `∀k. 0 ≤ k < n → res[k] = 1`. Посылка `assume` выполняется (`idx ≥ n ≥ 0`), проверяем конъюнкты `wp₁`:
* `length(set(res, idx, marker)) = max(n, idx + 1) = idx + 1` (так как `idx ≥ n`).
* Для `0 ≤ k < n`: поскольку `n ≤ idx`, имеем `k < length(res)` и `k ≠ idx`, значит `set(res, idx, marker)[k] = res[k] = 1`.
* Для `n ≤ k < idx`: `length(res) ≤ k < idx`, по правилам Funny пропуск заполняется нулями: `set(res, idx, marker)[k] = 0`.
* Для `k = idx`: `set(res, idx, marker)[idx] = marker`. ✔



**Завершение.**

* `I ∧ i < n ⇒ n − i > 0`. ✔
* `V' = n − (i + 1) = V − 1 < V`. ✔
* `V ≥ 0` следует из `i ≤ n` в `I`. ✔

**Проверка частного случая (`store/select` при записи в пустой массив по индексу 3).** При `n = 0, idx = 3, marker = 17` цикл выполняет `0` итераций (`res = []`), затем `set([], 3, 17)` даёт длину `max(0, 4) = 4`, индексы `0..2` заполняются нулями, индекс `3` равен `17` — получаем `[0, 0, 0, 17]`.

## 4. binarySearch

```funny
formula isSorted(a: int[]) =>
  forall(i: int | not (0 <= i and i + 1 < length(a)) or a[i] <= a[i + 1]);

binarySearch(a: int[], key: int)
  requires isSorted(a)
  returns found: int, pos: int
  ensures (found == 1 and 0 <= pos and pos < length(a) and a[pos] == key)
       or (found == 0 and pos == -1 and forall(k: int | not (0 <= k and k < length(a)) or a[k] != key))
  uses lo: int, hi: int, mid: int
{
  lo = 0;
  hi = length(a) - 1;
  found = 0;
  pos = -1;
  while (lo <= hi and found == 0)
    invariant isSorted(a)
      and 0 <= lo and hi < length(a) and lo <= hi + 1
      and (found == 0 or found == 1)
      and (not (found == 1) or (0 <= pos and pos < length(a) and a[pos] == key))
      and (not (found == 0) or (
          pos == -1
          and forall(k: int | not (0 <= k and k < lo) or a[k] < key)
          and forall(k: int | not (hi < k and k < length(a)) or a[k] > key)
      ))
  {
    mid = lo + (hi - lo) / 2;
    if (a[mid] == key) {
      found = 1;
      pos = mid;
    } else {
      if (a[mid] < key) lo = mid + 1;
      else hi = mid - 1;
    }
  }
}

```

**Спецификация.** `n = length(a)`.

* `P ≡ isSorted(a)`, где `isSorted(a) ≡ ∀i. 0 ≤ i ∧ i + 1 < n → a[i] ≤ a[i + 1]`.
* `Q ≡ (found = 1 ∧ 0 ≤ pos < n ∧ a[pos] = key) ∨ (found = 0 ∧ pos = −1 ∧ ∀k. 0 ≤ k < n → a[k] ≠ key)`.
* `I ≡ isSorted(a) ∧ 0 ≤ lo ∧ hi < n ∧ lo ≤ hi + 1 ∧ found ∈ {0, 1} ∧ (found = 1 → 0 ≤ pos < n ∧ a[pos] = key) ∧ (found = 0 → pos = −1 ∧ (∀k. 0 ≤ k < lo → a[k] < key) ∧ (∀k. hi < k < n → a[k] > key))`.
* `V = (hi − lo + 1) · (1 − found)`.
* `B ≡ lo ≤ hi ∧ found = 0`.

**Определённость.**

* Деление `(hi − lo) / 2`: `def = (2 ≠ 0)`, истинно всегда.
* Обращение `a[mid]`: из `0 ≤ lo ≤ hi < n` следует `0 ≤ (hi − lo) / 2 ≤ hi − lo`, откуда `0 ≤ lo ≤ mid ≤ hi < n`. Значит `def(a[mid])` выполнено. ✔

**Вычисление wp тела цикла относительно `I`.**

1. Ветка `a[mid] = key`: `wp₁ = wp(found = 1; pos = mid, I) = I[found/1, pos/mid]`.
2. Ветка `a[mid] < key`: `wp₂ = wp(lo = mid + 1, I) = I[lo/mid + 1]`.
3. Ветка `a[mid] > key`: `wp₃ = wp(hi = mid - 1, I) = I[hi/mid − 1]`.
4. Ветвление: `wp_if = def(a[mid]) ∧ (a[mid] = key → wp₁) ∧ (a[mid] < key → wp₂) ∧ (a[mid] > key → wp₃)`.
5. Шаг `mid`: `wp(тело, I) = (2 ≠ 0) ∧ wp_if[mid/lo + (hi − lo) / 2]`.

**Три условия инварианта.**

1. **Инициализация** `P ⇒ wp(lo = 0; hi = n - 1; found = 0; pos = -1, I)`:
* `isSorted(a)` — из `P`.
* `0 ≤ 0`, `n − 1 < n`, `0 ≤ (n − 1) + 1 = n` (верно и при `n = 0`).
* При `found = 0` и `pos = −1` диапазоны `0 ≤ k < 0` и `n − 1 < k < n` пусты. ✔


2. **Сохранение** `I ∧ lo ≤ hi ∧ found = 0 ⇒ wp(тело, I)`:
Массив `a` неизменяем, поэтому `isSorted(a)` сохраняется во всех ветках.
* **Ветка `a[mid] = key` (`wp₁`).** Устанавливаются `found = 1`, `pos = mid`. Из `0 ≤ mid < n` и `a[mid] = key` импликация для `found = 1` истинна. ✔
* **Ветка `a[mid] < key` (`wp₂`).** `lo' = mid + 1`: так как `lo ≤ mid ≤ hi`, имеем `0 < lo' ≤ hi + 1`. Из `isSorted(a)` для любого `k < mid + 1` следует `k ≤ mid ⇒ a[k] ≤ a[mid] < key`. ✔
* **Ветка `a[mid] > key` (`wp₃`).** `hi' = mid − 1`: так как `lo ≤ mid ≤ hi`, имеем `lo ≤ hi' + 1` и `hi' < n`. Из `isSorted(a)` для любого `k > mid − 1` следует `k ≥ mid ⇒ a[k] ≥ a[mid] > key`. ✔


3. **Выход** `I ∧ ¬(lo ≤ hi ∧ found = 0) ⇒ Q`:
Отрицание `¬B ≡ lo > hi ∨ found ≠ 0`.
* Если `found = 1`: из `I` сразу получаем `0 ≤ pos < n ∧ a[pos] = key` — первый дизъюнкт `Q`. ✔
* Если `found = 0`: тогда `lo > hi`. Для любого целого `0 ≤ k < n` либо `k < lo` (тогда `a[k] < key`), либо `k ≥ lo > hi` (тогда `a[k] > key`); в обоих случаях `a[k] ≠ key`, а `pos = −1` — второй дизъюнкт `Q`. ✔



**Завершение.**

* `I ∧ B ⇒ (hi − lo + 1) · 1 ≥ 1 > 0`. ✔
* В ветке `a[mid] = key`: `V' = (hi − lo + 1) · 0 = 0 < V`. ✔
* В ветке `a[mid] < key`: `V' = hi − mid ≤ hi − lo < V`. ✔
* В ветке `a[mid] > key`: `V' = mid − lo ≤ hi − lo < V`. ✔
* `V ≥ 0` в цикле следует из `lo ≤ hi + 1` и `found ∈ {0, 1}` в `I`. ✔

## 5. Комментарий о сложностях при верификации

* **Инвариант для цикла с ранним выходом (`binarySearch`):** пришлось объединить два взаимоисключающих состояния (`found = 0` и `found = 1`) в один предикат через импликации и добавить условие `lo ≤ hi + 1`, чтобы инвариант оставался истинным даже для пустого массива (`hi = −1, lo = 0`) и после сужения границ.
* **Условия определённости `def(e)`:** помимо основной логики, на каждом шаге необходимо проверять отсутствие исключений языка Funny — защиту от 32-битного переполнения `-x` (`x ≠ −2³¹`), деления на ноль (`d ≠ 0`) и выхода индекса за границы массива (`0 ≤ i < length(a)`).
* **Расширение массива с заполнением нулями (`prefixWithMarker`):** семантика `a[i] = v` как `set(a, i, v)` требует аккуратно разбивать область индексов в кванторах на сохраняемый префикс `[0, length(a))`, заполняемый нулями разрыв `[length(a), i)` и обновляемый элемент `i`.

## 6. Связь с проектом: автоматический VC-генератор

*(При вставке в итоговый отчёт раздел «Бонус: скрипт проверки на примерах» сдвигается на `## 7.`.)*

| Конструкция Funny | Правило вывода `wp` / VC | Реализация в VC-генераторе |
| --- | --- | --- |
| `x = e;` | `def(e) ∧ Q[x/e]` | Синтаксическая подстановка выражения `e` вместо всех свободных вхождений `x` в формуле `Q` и добавление конъюнкта определённости `def(e)` |
| `a[i] = v;` | `i ≥ 0 ∧ Q[a/set(a, i, v)]` | Обессахаривание в `a = set(a, i, v)` с кодированием через теорию массивов (`select`/`store`), новой длиной `max(length(a), i + 1)` и заполнением разрыва нулями |
| `S1; S2` | `wp(S1, wp(S2, Q))` | Рекурсивный обход блока операторов по AST справа налево (от постусловия `ensures` к началу функции) |
| `if (B) S1 else S2` | `def(B) ∧ (B → wp(S1, Q)) ∧ (¬B → wp(S2, Q))` | Ветвление вычисления `wp` по обеим ветвям AST с последующим объединением в конъюнкцию импликаций |
| `assert B;` / `assume B;` | `def(B) ∧ B ∧ Q` / `def(B) ∧ (B → Q)` | Генерация обязательства доказательства (`∧`) для `assert` и добавление гипотезы в посылку (`→`) для `assume` |
| `while (B) invariant I` | `I` в месте вызова + отдельные VC | Разрыв цепочки `wp` с подстановкой `I` и порождение независимых VC для сохранения инварианта `I ∧ B ⇒ def(B) ∧ wp(S, I)` и выхода `I ∧ ¬B ⇒ def(B) ∧ Q` |
| `formula f(args) => P` | Раскрытие определения `P[args/vals]` | Подстановка тела формулы при трансляции предикатов `requires`, `ensures` и `invariant` в логическое представление |
| Вход в функцию | `length(arr) = 0` для локальных/возвращаемых `int[]` | Добавление в посылку итоговой импликации `P ∧ init_arrays ⇒ wp(body, Q)` ограничений пустоты для всех непараметрических массивов


## 6. Бонус: скрипт проверки на примерах

Файл `hw6_check.py`: