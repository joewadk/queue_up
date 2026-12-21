"""Independent checks for catalog coverage, paired counterexamples and selected answers."""
import itertools
import json
import re
import unittest
from pathlib import Path

root = Path(__file__).resolve().parents[1]
pack = json.loads((root / "internal/http/static/interviews.json").read_text(encoding="utf8"))
by_id = {item["id"]: item for item in pack}


class PackTests(unittest.TestCase):
    def test_coverage(self):
        seed = (root / "migrations/005_seed_problems.sql").read_text(encoding="utf8")
        slugs = set(re.findall(r"VALUES \(\d+, '([^']+)'", seed))
        self.assertEqual(len(slugs), 153)
        slugs.update(["walls-and-gates", "rotting-oranges", "encode-and-decode-strings",
                      "reconstruct-itinerary"])
        self.assertEqual(len(pack), len(by_id))
        for slug in slugs:
            items = [p for p in pack if p["slug"] == slug and p["id"].startswith("nc-")]
            self.assertEqual(len(items), 2, slug)
            a, b = items
            self.assertNotEqual(a["prompt"], b["prompt"])
            self.assertNotEqual(a["solution"], b["solution"])
            for item in items:
                cases = item["tests"]
                self.assertGreaterEqual(len(cases), 6)
                self.assertEqual(len(cases), len({str(args) for args, _ in cases}))
                self.assertGreater(len({str(want) for _, want in cases}), 1)
                self.assertEqual(item["caseIndex"], 1)

    def check_pair(self, rank, oracle):
        for side in ("a", "b"):
            for args, expected in by_id[f"nc-{rank}-{side}"]["tests"]:
                with self.subTest(rank=rank, side=side, args=args):
                    self.assertEqual(oracle(*args)[side == "b"], expected)

    def test_pair_counts(self):
        def pair_counts(a, k):
            edges = [(i,j) for i,j in itertools.combinations(range(len(a)), 2)
                     if a[i]+a[j] == k]
            def match(indices):
                if not indices:
                    return 0
                i = indices[0]
                best = match(indices[1:])
                for j in indices[1:]:
                    if (i,j) in edges:
                        best = max(best, 1+match([v for v in indices[1:] if v != j]))
                return best
            return len(edges), match(list(range(len(a))))
        self.check_pair(3, pair_counts)

    def test_boundaries(self):
        def palindrome(s):
            deletions = [s[:i]+s[i+1:] for i in range(len(s))]
            return (s==s[::-1] or any(w==w[::-1] for w in deletions),
                    sum(a!=b for a,b in zip(s,s[::-1])) <= 2)
        self.check_pair(13, palindrome)
        self.check_pair(56, lambda a,k: (sum(x<k for x in a),sum(x<=k for x in a)))
        def speeds(a,h):
            return (next(s for s in range(1,sum(a)+1) if s*h >= sum(a)),
                    next(s for s in range(1,sum(a)+1)
                         if sum(x//s+bool(x%s) for x in a)<=h))
        self.check_pair(58,speeds)
        def subarrays(a):
            n = len(a)
            return (max(sum(a[i:j]) for i in range(n) for j in range(i+1,n+1)),
                    max(sum((a+a)[i:i+j]) for i in range(n) for j in range(1,n+1)))
        self.check_pair(126,subarrays)

    def test_combinatorics(self):
        def coin_counts(coins,k):
            def orders(left):
                if left == 0:
                    return 1
                return sum(orders(left-x) for x in coins if x<=left)
            sets = sum(sum(row)==k for n in range(k+1)
                       for row in itertools.combinations_with_replacement(coins,n))
            return sets,orders(k)
        self.check_pair(118,coin_counts)
        def counts(a,k):
            return [sum(sum(x*y for x,y in zip(a,coeff))==k
                        for coeff in itertools.product(options,repeat=len(a)))
                    for options in [(-1,1),(-1,0,1)]]
        self.check_pair(119,counts)
        def itinerary(tickets):
            routes = [[u for u,v in seq]+[seq[-1][1]] for seq in itertools.permutations(tickets)
                      if seq[0][0]=='J' and all(x[1]==y[0] for x,y in zip(seq,seq[1:]))]
            return (min(routes),max(routes)) if routes else ([],[])
        self.check_pair(158,itinerary)


if __name__ == "__main__":
    unittest.main()
