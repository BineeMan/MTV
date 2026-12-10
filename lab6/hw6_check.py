from typing import List, Tuple


def funny_set(a: List[int], i: int, v: int) -> List[int]:
    assert i >= 0, f"Negative index: {i}"
    res = list(a)
    if i >= len(res):
        res.extend([0] * (i + 1 - len(res)))
    res[i] = v
    return res


def funny_get(a: List[int], i: int) -> int:
    assert 0 <= i < len(a), f"Index out of bounds: {i}"
    return a[i]


def funny_div(x: int, d: int) -> int:
    assert d != 0, "Division by zero"
    return int(x / d)


def abs_quotient(x: int, d: int) -> int:
    assert x >= -2147483647 and d > 0
    ax = x if x >= 0 else -x
    assert ax >= 0 and d != 0
    q = funny_div(ax, d)
    assert q >= 0 and ((x >= 0 and q == funny_div(x, d)) or (x < 0 and q == funny_div(-x, d)))
    return q


def linear_search(a: List[int], key: int) -> int:
    i = 0
    idx = -1
    while True:
        inv = (
            0 <= i <= len(a)
            and (idx != -1 or all(funny_get(a, k) != key for k in range(i)))
            and (
                idx == -1
                or (
                    0 <= idx < i
                    and funny_get(a, idx) == key
                    and all(funny_get(a, k) != key for k in range(idx))
                )
            )
        )
        assert inv
        if not (i < len(a) and idx == -1):
            break
        v_prev = len(a) - i
        assert v_prev > 0
        if funny_get(a, i) == key:
            idx = i
        i = i + 1
        assert (len(a) - i) < v_prev

    post = (
        0 <= idx < len(a)
        and funny_get(a, idx) == key
        and all(funny_get(a, k) != key for k in range(idx))
    ) or (idx == -1 and all(funny_get(a, k) != key for k in range(len(a))))
    assert post
    return idx


def prefix_with_marker(n: int, idx: int, marker: int) -> List[int]:
    assert n >= 0 and idx >= n
    res: List[int] = []
    i = 0
    while True:
        inv = 0 <= i <= n and len(res) == i and all(funny_get(res, k) == 1 for k in range(i))
        assert inv
        if not (i < n):
            break
        v_prev = n - i
        res = funny_set(res, i, 1)
        i = i + 1
        assert (n - i) < v_prev

    assert len(res) == n and idx >= n
    res = funny_set(res, idx, marker)
    post = (
        len(res) == idx + 1
        and all(funny_get(res, k) == 1 for k in range(n))
        and all(funny_get(res, k) == 0 for k in range(n, idx))
        and funny_get(res, idx) == marker
    )
    assert post
    return res


def is_sorted(a: List[int]) -> bool:
    return all(funny_get(a, i) <= funny_get(a, i + 1) for i in range(len(a) - 1))


def binary_search(a: List[int], key: int) -> Tuple[int, int]:
    assert is_sorted(a)
    lo = 0
    hi = len(a) - 1
    found = 0
    pos = -1
    while True:
        inv = (
            is_sorted(a)
            and 0 <= lo
            and hi < len(a)
            and lo <= hi + 1
            and found in (0, 1)
            and (found != 1 or (0 <= pos < len(a) and funny_get(a, pos) == key))
            and (
                found != 0
                or (
                    pos == -1
                    and all(funny_get(a, k) < key for k in range(lo))
                    and all(funny_get(a, k) > key for k in range(hi + 1, len(a)))
                )
            )
        )
        assert inv
        if not (lo <= hi and found == 0):
            break
        v_prev = (hi - lo + 1) * (1 - found)
        assert v_prev > 0
        mid = lo + funny_div(hi - lo, 2)
        if funny_get(a, mid) == key:
            found = 1
            pos = mid
        elif funny_get(a, mid) < key:
            lo = mid + 1
        else:
            hi = mid - 1
        assert (hi - lo + 1) * (1 - found) < v_prev

    post = (found == 1 and 0 <= pos < len(a) and funny_get(a, pos) == key) or (
        found == 0 and pos == -1 and all(funny_get(a, k) != key for k in range(len(a)))
    )
    assert post
    return found, pos


if __name__ == "__main__":
    assert abs_quotient(-17, 5) == 3
    assert abs_quotient(0, 4) == 0
    assert linear_search([], 5) == -1
    assert linear_search([4, 7, 2, 7, 9], 7) == 1
    assert linear_search([4, 7, 2, 7, 9], 8) == -1
    assert prefix_with_marker(0, 3, 17) == [0, 0, 0, 17]
    assert prefix_with_marker(2, 4, 99) == [1, 1, 0, 0, 99]
    assert binary_search([], 5) == (0, -1)
    assert binary_search([1, 3, 5, 7, 9], 7) == (1, 3)
    assert binary_search([1, 3, 5, 7, 9], 6) == (0, -1)
    print("OK")