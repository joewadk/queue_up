"""Compile original paired interview exercises into the offline app asset.
Run with python backend/practice/build.py. Seeds and ordering are deterministic.
"""
import json
import random
from pathlib import Path
from copy import deepcopy

here = Path(__file__).resolve().parent
dest = here.parent / 'internal/http/static/interviews.json'
originals = json.loads((here/'originals.json').read_text(encoding='utf-8'))
catalog = json.loads((here/'catalog.json').read_text(encoding='utf-8'))
groups = {}


def evaluate(src, fixtures):
    scope = {}
    exec(src, scope)
    return [scope['solve'](*deepcopy(args)) for args in fixtures]

def family(rank, args, cases, first, second, hint, body, rules=''):
    info = catalog[str(rank)]
    assert rank not in groups
    tests = []
    for case in cases:
        args_list = list(case) if isinstance(case,tuple) else [case]
        if args_list not in tests:
            tests.append(args_list)
    starter = 'def solve('+args+'):\n'
    def branch(line, side):
        if '|' not in line:
            return line
        a,b = line.split('|')
        return a if side == 0 else ' '*(len(a)-len(a.lstrip()))+b
    def source(side):
        output = []
        unconditional = None
        for raw in body.strip('\n').splitlines():
            line = branch(raw, side)
            if line.strip() == 'pass':
                continue
            depth = len(line) - len(line.lstrip())
            if unconditional is not None:
                if depth > unconditional:
                    line = line[4:]
                else:
                    unconditional = None
            if line.strip() == 'if True:':
                unconditional = depth
                continue
            output.append('    ' + line)
        return starter + '\n'.join(output)
    refs = [source(0), source(1)]
    answers = [evaluate(ref,tests) for ref in refs]
    different = [i for i in range(len(tests)) if answers[0][i]!=answers[1][i]]
    if len(tests)<6 or not different:
        raise ValueError((rank,len(tests),len(different)))
    def short(v):
        return repr(v)
    sample = random.Random(rank)
    sample.shuffle(different)
    groups[rank]=[]
    for side,desc in enumerate((first,second)):
        name, task = desc.split(':',1)
        alt, other = (first,second)[1-side].split(':',1)
        pool = list(range(len(tests)))
        sample.shuffle(pool)
        mismatch = different[side % len(different)]
        agree = [i for i in pool if i not in different]
        pool.sort(key=lambda i:len(str(tests[i])))
        middle = pool[len(pool)//2:]
        # Prefer a short, nonempty example and keep the debugging witness separate.
        examples = [i for i in pool if i != mismatch]
        def score(i):
            return (not bool(answers[side][i]), i not in different,
                    abs(len(str(tests[i]))-24))
        example = min(examples,key=score)
        # Reserve case 2 for a witness against the companion implementation.
        picks = list(dict.fromkeys([example,mismatch]+agree[:1]+different[:3]+pool[:1]+pool[-1:]+middle+pool))
        chosen = picks[:min(10,len(tests))]
        witness = 'solve('+', '.join(map(short,tests[mismatch]))+')'
        expected = short(answers[side][mismatch])
        actual = short(answers[1-side][mismatch])
        item = dict(id=f'nc-{rank}-'+('a','b')[side], **info, variant=name,
            title=info['family']+' · '+name, prompt=task,
            limit=rules,
            starter=starter, tests=[[tests[i],answers[side][i]] for i in chosen],
            example='', probe='What would change under this rule? '+other+' Give an input that separates the two versions.',
            hint=hint, ask='Can you explain why the '+alt.lower()+' version fails on case 2?',
            why=f'{witness} must give {expected}. Applying the other rule gives {actual}. {hint}',
            solution=refs[side],bug=refs[1-side],debug='Trace case 2 and find the first decision that violates the requirement. Predict the actual output before editing.',caseIndex=1)
        groups[rank].append(item)

# Each family shares a fixture pool. Each branch defines a different contract.
# A section of Python separated by | selects the two expressions or statements.
nums = [[2,1,2,3,1],[4,4,4],[1,2,3,4],[0],[3,1,3,2,3,1],[2,2,1,1],[9,5,4,3,2,1],[1,3,2,5],[5,2,1],[1,1],[1,2],[1,2,1],[2,1],[4,1,3,2,1,3]]
signed = nums + [[-2,1,-3,4,-1,2,1,-5,4],[0,0,1,0],[-4,-3,-2],[2,-1,2,0,-2],[-1,0,1,2,-1,-4],[-1,-1,2,2,0,0]]
words = ["abba","aba","abcabc","aaa","a","abca","cabbbac","xyyz","ab","abc","babad","cbbd","aaaaab","racecar","aabcbaa"]
strings = [["eat","tea","ate","a","a","b"],["a","b","c"],["a"],["aa","aa","a","b"],["ab","ba","a","aa","aaa"],["tea","eat","are","ear"],["z","a","z","z","a"],["ax","xa","aa","aa","a"]]
def cross(pool, ks):
    return [(a,k) for a in pool for k in ks]

family(1,"a",nums,"First repeat:Return the first value encountered a second time, or -1.","Duplicate pairs:Count all equal index pairs i < j.","Store the number of earlier sightings of each value.", """
seen = {}
pairs = 0
for x in a:
    old = seen.get(x, 0)
    if old:
        return x|pairs += old
    seen[x] = old + 1
return -1|return pairs""","Integers. Aim for O(n) time.")
family(2,"a, b",[(a,b) for a in words for b in words if len(a)==len(b)],"Substitutions:Minimum replacements in a to make an anagram of b.","Shared tiles:Maximum length of a word buildable independently from each string.","Count matching copies before considering replacements. Inputs have equal length.", """
common = sum(min(a.count(c), b.count(c)) for c in set(a))
return len(a) - common|return common""","Both strings have the same length.")
family(3,"a, k",cross(signed,[0,2,3,5,6]),"Pair multiplicity:Count all index pairs whose values sum to k. A position may appear in several pairs.","Disjoint pairs:Find the maximum number of pairs summing to k if each position can be used once.","Look up the complement before storing the current number.", """
seen = {}
ans = 0
for x in a:
    y = k - x
    if seen.get(y, 0):
        ans += seen[y]|ans += 1
        pass|seen[y] -= 1; continue
    seen[x] = seen.get(x, 0) + 1
return ans""","Each pair must have distinct indices i < j. Aim for one pass.")
family(4,"words",strings,"Family sizes:Group anagrams and return the group sizes in ascending order.","Representatives:Return the alphabetically first word from each anagram group, sorted.","Use a canonical key and keep repeated words.", """
groups = {}
for word in words:
    key = ''.join(sorted(word))
    groups.setdefault(key, []).append(word)
return sorted(len(g) for g in groups.values())|return sorted(min(g) for g in groups.values())""","Lowercase words. Keep repeated entries.")
family(5,"a, k",cross(nums,[1,2,3]),"Most frequent:Return up to k distinct values by decreasing frequency.","Least frequent:Return up to k distinct values by increasing frequency.","Break ties by smaller value. Count before ranking.", """
freq = {}
for x in a:
    freq[x] = freq.get(x, 0) + 1
pairs = [(-freq[x], x) for x in freq]|pairs = [(freq[x], x) for x in freq]
return [x for _, x in sorted(pairs)[:k]]""", "Break frequency ties by smaller value.")
family(6,"a",signed,"Omit neighbors:For each index return the product outside its three-position neighborhood, excluding itself and its adjacent positions.","Omit next:For each index multiply all values except itself and the next position if present.","Products of empty ranges are 1. Build prefix and suffix products without division.", """
n = len(a)
left = [1] * (n+1)
right = [1] * (n+1)
for i in range(n):
    left[i+1] = left[i] * a[i]
    right[n-1-i] = right[n-i] * a[n-1-i]
return [left[max(i-1,0)] * right[min(i+2,n)] for i in range(n)]|return [left[i] * right[min(i+2,n)] for i in range(n)]""","An empty product is 1.")
boards = [[[0]*4 for _ in range(4)] for _ in range(12)]
for i,b in enumerate(boards):
    b[0][0] = 1
    b[(i+1)//4][(i+1)%4] = 1
    if i%2: b[2][2]=b[2][3]=2
family(7,"grid",boards,"Row and box audit:Count invalid rows and 2×2 boxes combined.","Column and box audit:Count invalid columns and 2×2 boxes combined.","A unit fails once if any nonzero digit repeats. Track a fresh set for each unit.", """
units = grid[:]|units = list(zip(*grid))
for i in (0,2):
    for j in (0,2):
        units.append([grid[r][c] for r in (i,i+1) for c in (j,j+1)])
bad = 0
for unit in units:
    a = [x for x in unit if x]
    bad += len(set(a)) != len(a)
return bad""","4×4 Sudoku. Ignore zeros. Count each unit with a repeated digit once.")
family(8,"a",signed,"Run starts:Return all starts of maximal consecutive runs, sorted.","Run lengths:Return lengths of maximal consecutive runs in order of their starting values.","Ignore repeated values. Only a number without a predecessor can start a run.", """
values = set(a)
out = []
for x in sorted(values):
    if x-1 not in values:
        y = x
        while y in values:
            y += 1
        out.append(x)|out.append(y-x)
return out""","Ignore duplicate values.")
ops=[[1,2,0,3,0],[4,1,2,0,0,0],[5,5,0,0],[2,0,3,0],[1,3,2,0,4,0],[3,1,3,0],[4,3,2,1,0,0],[9,2,3,0,0,4,0]]
family(9,"ops",ops,"Stack reads:Use only queue operations. Return values removed by each pop.","Stack peeks:Use only queue operations. Return the top just after each pop or -1 if empty.","Rotate all older entries behind each new one.", """
q, out = [], []
for x in ops:
    if x:
        q.append(x)
        for _ in range(len(q)-1):
            q.append(q.pop(0))
    else:
        value = q.pop(0)
        out.append(value)|out.append(q[0] if q else -1)
return out""","Positive values push. Zero pops a nonempty stack.")
family(10,"a, k",cross(signed,[2,3,4]),"Trailing means:Return each trailing mean rounded down. Use shorter windows at the start.","Full means:Return each trailing mean rounded down, skipping incomplete windows.","Subtract the element that leaves before dividing.", """
total, out = 0, []
for i,x in enumerate(a):
    total += x
    if i >= k:
        total -= a[i-k]
    if i >= 0:|if i+1 >= k:
        out.append(total // min(k,i+1))
return out""","Window size k is positive.")
family(11,"ops, k",cross(ops,[1,2,3]),"Reject overflow:Return removed items. Ignore insertions into a full queue.","Overwrite overflow:Return removed items. A full queue discards its oldest item on insertion.","Track the front index and live size separately.", """
q = [0]*k
head = size = 0
out = []
for x in ops:
    if x:
        if size == k:
            continue|head = (head+1)%k; size -= 1
        q[(head+size)%k] = x
        size += 1
    elif size:
        out.append(q[head])
        head = (head+1)%k
        size -= 1
return out""","Capacity k. Positive values enqueue. Zero dequeues if possible.")
family(12,"times, span",cross([sorted(set(a)) for a in nums],[1,2,3]),"Inclusive window:Count calls in [t−span,t] at every call.","Exclusive cutoff:Count calls in (t−span,t] at every call.","Move a left pointer until the oldest included timestamp satisfies the boundary.", """
left = 0
out = []
for i,t in enumerate(times):
    while times[left] < t-span:|while times[left] <= t-span:
        left += 1
    out.append(i-left+1)
return out""","Timestamps strictly increase. span > 0.")
family(13,"s",words,"One deletion:Can s become a palindrome with at most one deletion?","One edit:Can s become a palindrome with at most one character substitution?","At the first mismatch consider the exact operation allowed.", """
l, r = 0, len(s)-1
while l < r and s[l] == s[r]:
    l += 1
    r -= 1
a, b = s[l+1:r+1], s[l:r]
return a == ''.join(reversed(a)) or b == ''.join(reversed(b))|return a[:-1] == ''.join(reversed(a[:-1]))""","Case-sensitive. Return a boolean.")
family(14,"a, k",cross([sorted(a) for a in signed],[0,2,3,5]),"Strict bound:Count pairs i < j with sum below k.","Inclusive bound:Count pairs i < j with sum at most k.","If the extremes fit, the left endpoint works with every remaining partner.", """
l, r, count = 0, len(a)-1, 0
while l < r:
    if a[l]+a[r] < k:|if a[l]+a[r] <= k:
        count += r-l
        l += 1
    else:
        r -= 1
return count""","a is sorted. Aim for O(n).")
family(15,"a, k",cross(signed,[0,2,4,6,8]),"Distinct triples:Count distinct unordered value triples summing to k.","Index triples:Count index triples i < j < l summing to k.","Sort and count earlier complements for each fixed first element.", """
a = sorted(a)
found = set()
count = 0
for i,x in enumerate(a):
    seen = {}
    for y in a[i+1:]:
        z = k-x-y
        if z in seen:
            found.add((x,z,y))|count += seen[z]
        seen[y] = seen.get(y,0)+1
return len(found)|return count""","Use three distinct positions.")
family(16,"a, k",cross(nums,[1,2,3]),"Minimum width:Maximize water area using walls at least k positions apart.","Maximum width:Maximize water area using walls at most k positions apart.","The shorter wall sets the height. Check the width constraint before scoring.", """
best = 0
for i in range(len(a)):
    for j in range(i+1,len(a)):
        if j-i >= k:|if j-i <= k:
            best = max(best,(j-i)*min(a[i],a[j]))
return best""","Area is distance times shorter height. Return 0 when impossible. n ≤ 500.")
family(17,"a",nums,"Deepest puddle:Return the largest depth above any single bar after rain.","Wet bars:Count bars covered by a positive depth of rainwater.","The lower of the highest walls on each side fixes the water level.", """
right = [0]*len(a)
high = 0
for i in range(len(a)-1,-1,-1):
    high = max(high,a[i])
    right[i] = high
left = answer = 0
for i,h in enumerate(a):
    left = max(left,h)
    depth = min(left,right[i])-h
    answer = max(answer,depth)|answer += depth > 0
return answer""","Unit widths. Water spills over both edges.")
family(18,"prices, fee",cross(nums,[0,1,2]),"Single sale:Maximize profit with at most one completed trade.","Repeat sales:Maximize profit with any number of nonoverlapping trades.","Distinguish cash after selling from the best balance while holding.", """
cash, hold = 0, -prices[0]
for p in prices:
    old = cash
    cash = max(cash,hold+p-fee)
    hold = max(hold,-p)|hold = max(hold,old-p)
return cash""","Pay fee on each sale. Hold at most one share. You may skip trading.")
family(19,"s, k",cross(words,[1,2,3]),"Capped frequency:Longest substring where each character appears at most k times.","Capped alphabet:Longest substring containing at most k distinct characters.","Increment one count on entry and shrink only until the window becomes legal.", """
counts = {}
left = best = 0
for i,c in enumerate(s):
    counts[c] = counts.get(c,0)+1
    while counts.get(c,0) > k:|while len(counts) > k:
        x = s[left]
        counts[x] -= 1
        if not counts[x]:
            del counts[x]
        left += 1
    best = max(best,i-left+1)
return best""","Return the length. k ≥ 1.")
family(20,"s, k",cross(words,[0,1,2]),"Fixed letter:Longest substring that can become all a with at most k replacements.","Either letter:Longest substring that can become all a or all b with at most k replacements.","Count nonmatching characters for each possible target.", """
best = 0
for goal in 'a':|for goal in 'ab':
    left = cost = 0
    for i,c in enumerate(s):
        cost += c != goal
        while cost > k:
            cost -= s[left] != goal
            left += 1
        best = max(best,i-left+1)
return best""","Return its length, or zero.")

family(21,"s, p",cross(words,['ab','aa','ba','bc']),"All matches:Return start indices of every anagram of p in s, including overlaps.","Disjoint matches:Return start indices of the earliest greedy nonoverlapping anagrams of p in s.","Compare counts in a fixed-size window. Decide how far to advance after a match.", """
i, out = 0, []
while i+len(p) <= len(s):
    if sorted(s[i:i+len(p)]) == sorted(p):
        out.append(i)
        i += 1|i += len(p)
    else:
        i += 1
return out""","p is nonempty. Use zero-based indices.")
family(22,"s, p",cross(words,['aa','aab','bb','abc']),"Distinct cover:Find the shortest substring of s covering every distinct character in p.","Full cover:Find the shortest substring of s covering all copies in p.","Shrink from the left while every required count is satisfied.", """
need = {c:1 for c in p}|need = {c:p.count(c) for c in p}
out = ''
left = 0
for i,c in enumerate(s):
    if c in need:
        need[c] -= 1
    while max(need.values()) <= 0:
        if not out or i-left+1 < len(out):
            out = s[left:i+1]
        if s[left] in need:
            need[s[left]] += 1
        left += 1
return out""","Return the earliest tie or an empty string. p is nonempty.")
family(23,"a, k",cross(nums,[2,3]),"Oldest maximum:Return indices of each window maximum. Prefer earlier ties.","Newest maximum:Return indices of each window maximum. Prefer later ties.","Keep decreasing candidates. Equality decides which indices survive.", """
q, out = [], []
head = 0
for i,x in enumerate(a):
    while len(q)>head and a[q[-1]] < x:|while len(q)>head and a[q[-1]] <= x:
        q.pop()
    q.append(i)
    if q[head] <= i-k:
        head += 1
    if i+1 >= k:
        out.append(q[head])
return out""","Full windows of width k. Use absolute zero-based indices.")
parens=['()','(())','()()','())','(((','(()())','(()','))((','()())(','((()))','()(())','(()(()))']
family(24,"s",parens,"Peak depth:Return maximum nesting depth, or -1 for an invalid string.","Outer groups:Return the number of top-level groups, or -1 for an invalid string.","Track the balance and each return to zero.", """
n = ans = 0
for c in s:
    n += 1 if c == '(' else -1
    if n < 0:
        return -1
    ans = max(ans,n)|ans += n == 0
return -1 if n else ans""","Only ( and ) appear.")
family(25,"ops",ops,"Minimum history:Report the minimum before every pop.","Minimum ties:Report how many times the minimum occurs before every pop.","Save the minimum and its multiplicity with each pushed entry.", """
stack, out = [], []
for x in ops:
    if x:
        m,c = stack[-1] if stack else (x,0)
        stack.append((min(m,x),c if m<x else c+1 if m==x else 1))
    else:
        m,c = stack.pop()
        out.append(m)|out.append(c)
return out""","Positive numbers push. Zero pops a nonempty stack.")
family(26,"tokens",[[str(x),str(y),op,'2','+'] for x in [-7,3,5] for y in [2,3] for op in ['-','/','*']],"Floor division:Evaluate postfix arithmetic with division rounded down.","Truncating division:Evaluate postfix arithmetic with division toward zero.","Pop the right operand before the left. Negative division separates the policies.", """
stack = []
for t in tokens:
    if t not in ('+','-','*','/'):
        stack.append(int(t))
        continue
    y,x = stack.pop(),stack.pop()
    if t == '+': v = x+y
    elif t == '-': v = x-y
    elif t == '*': v = x*y
    else: v = x//y|else: v = int(x/y)
    stack.append(v)
return stack[0]""","Valid expressions. Intermediate magnitudes below 10⁶.")
family(27,"n, k",[(n,k) for n in range(1,7) for k in range(1,n+1)],"Depth ceiling:Count balanced strings with n pairs and nesting depth at most k.","Exact depth:Count balanced strings with n pairs and maximum nesting depth exactly k.","Backtrack with the count of unused openings and current balance.", """
def count(left,h,peak):
    if not left:
        return 1|return int(peak == k)
    total = count(left,h-1,peak) if h else 0
    if h < k:
        total += count(left-1,h+1,max(peak,h+1))
    return total
return count(n,0,0)""","1 ≤ k ≤ n ≤ 10.")
family(28,"temps",nums,"Equal days count:For each day give the wait until an equal or warmer reading.","Colder front:For each day give the wait until a strictly colder reading.","Keep a stack of unresolved day indices.", """
ans = [0]*len(temps)
stack = []
for i,t in enumerate(temps):
    while stack and temps[stack[-1]] <= t:|while stack and temps[stack[-1]] > t:
        j = stack.pop()
        ans[j] = i-j
    stack.append(i)
return ans""","Return 0 if no such later day exists.")
family(29,"times",[a for a in nums if min(a)>0],"Merge at finish:Return final fleet sizes in front-to-back order. Cars arriving together merge.","Separate finish:Return final fleet sizes in front-to-back order. Cars meeting only at the finish stay separate.","The time of the last independent fleet controls whether the next car catches it.", """
out = []
last = 0
for t in times:
    if t > last:|if t >= last:
        out.append(1)
        last = t
    else:
        out[-1] += 1
return out""","Positive free arrival times in front-to-back order. No passing. A car catching a fleet adopts its arrival time.")
family(30,"h",nums,"Largest square:Return the largest square area under a histogram.","Wide rectangle:Return the largest rectangle area with width at least two, or zero.","For each possible span the shortest bar bounds the height.", """
best = 0
for i in range(len(h)):
    low = h[i]
    for j in range(i,len(h)):
        low = min(low,h[j])
        width = j-i+1
        area = min(low,width)**2|area = low*width if width >= 2 else 0
        best = max(best,area)
return best""","Unit bars. Integer side lengths. n ≤ 500.")
lists = "Use node indices in the supplied next array. Start at 0. −1 means null. No cycles."
chains = []
for n in range(2,9):
    for order in [list(range(n)),[0]+list(range(n-1,0,-1))]:
        link=[-1]*n
        for i,j in zip(order,order[1:]): link[i]=j
        chains.append(link)
walk="""order = []
i = 0
while i != -1:
    order.append(i)
    i = nxt[i]
"""
family(31,"nxt, k",cross(chains,[1,2,3]),"Reverse head:Reverse the first k reachable nodes. Return traversal indices.","Reverse tail:Reverse the last k reachable nodes. Return traversal indices.","Collect exactly the reachable indices, then splice the selected segment.",walk+"""
return order[:k][::-1]+order[k:]|return order[:-k]+order[-k:][::-1]""",lists+" Reverse all if k exceeds length.")
pairs=[(sorted(a),sorted(b)) for a in nums[:8] for b in nums[3:8]]
family(32,"a, b",pairs,"Stable source order:Merge sorted node values. Return source letters as a string, taking A first on ties.","Reverse tie order:Merge sorted node values. Return source letters as a string, taking B first on ties.","Advance only the selected cursor.", """
i = j = 0
out = ''
while i<len(a) and j<len(b):
    if a[i]<=b[j]:|if a[i]<b[j]:
        out += 'A'
        i += 1
    else:
        out += 'B'
        j += 1
return out+'A'*(len(a)-i)+'B'*(len(b)-j)""","Inputs are list values in traversal order.")
family(33,"nxt",chains,"Outside in:Alternate first and last remaining nodes, starting at the front.","Tail first:Alternate first and last remaining nodes, starting at the back.","Two indices can consume the traversal without reusing the middle.",walk+"""
out = []
while order:
    out.append(order.pop(0))|out.append(order.pop())
    if order:
        out.append(order.pop())|out.append(order.pop(0))
return out""",lists+" Return traversal indices.")
family(34,"nxt, k",[(a,k) for a in chains for k in range(1,len(a)+1)],"Remove from tail:Remove node k counted from the end, then return traversal indices.","Remove symmetric pair:Remove both kth nodes counted from opposite ends, then return traversal indices.","Identify positions before deleting anything. The two positions may coincide.",walk+"""
drop = [len(order)-k]|drop = [k-1,len(order)-k]
return [x for i,x in enumerate(order) if i not in drop]""",lists+" k is one-based.")
family(35,"random",[[1,0,-1],[0,0,0],[1,2,0],[2,1,0],[0],[-1,0],[1,1,0,1],[2,2,1,0]],"Reversed copy:Clone nodes in reverse order and remap their random links.","Rotated copy:Move the first node to the end of the clone and remap random links.","Build the old-to-new index map before translating any link.", """
n = len(random)
order = list(range(n))[::-1]|order = list(range(1,n))+[0]
index = {x:i for i,x in enumerate(order)}
return [index.get(random[i],-1) for i in order]""","Each entry is a zero-based random target or -1. Return the new array of targets.")
family(36,"a, b",pairs,"Units first:Add two lists of decimal digits, least significant first.","Units last:Add two lists of decimal digits, most significant first.","Process both lists from their units end and preserve the last carry.", """
a,b = a[:],b[:]|a,b = a[::-1],b[::-1]
out = []
carry = 0
for i in range(max(len(a),len(b))):
    x = carry+(a[i] if i<len(a) else 0)+(b[i] if i<len(b) else 0)
    out.append(x%10)
    carry = x//10
if carry:
    out.append(carry)
return out|return out[::-1]""","Return digits in the same order. No leading zeros.")
family(37,"nxt",chains[:4]+[[1,2,0],[1,2,1],[0],[2,0,1],[1,1],[1,2,3,3],[2,-1,2]],"Cycle entry:Return the first repeated node index, or -1 if acyclic.","Cycle length:Return the cycle length, or zero if acyclic.","Record the first visit time of each index.", """
seen = {}
i = 0
while i != -1 and i not in seen:
    seen[i] = len(seen)
    i = nxt[i]
return i|return 0 if i == -1 else len(seen)-seen[i]""","Start at node 0. nxt holds zero-based links or -1.")
family(38,"a",[[1,2,1],[2,1,2],[3,1,2,3],[1,3,2,2],[2,1,2,2],[1,1,1],[2,2,1,3],[1,2,3,1,4]],"Second sighting:Return the index where the duplicate first repeats.","Copy count:Return the total occurrences of the repeated number.","A single distinct value repeats, possibly more than twice.", """
seen = set()
for i,x in enumerate(a):
    if x in seen:
        return i|return a.count(x)
    seen.add(x)""","One value repeats. Use zero-based indices.")
family(39,"requests, k",cross(nums+[[1,2,1,3,2,3],[1,2,3,2,1]], [1,2,3]),"LRU misses:Count misses when evicting the least recently used item.","MRU misses:Count misses when evicting the most recently used item.","Move each hit to the newest end before processing another request.", """
cache = []
misses = 0
for x in requests:
    if x in cache:
        cache.remove(x)
    else:
        misses += 1
        if len(cache) == k:
            cache.pop(0)|cache.pop()
    cache.append(x)
return misses""","Capacity k. Start empty. Insert on every miss. k ≤ 100.")
family(40,"lists",[[a,b,[1,3]] for a,b in pairs],"Union merge:Merge sorted lists and return distinct values in ascending order.","Intersection merge:Return distinct values present in every list in ascending order.","Track how many separate lists contain each value.", """
counts = {}
for a in lists:
    for x in set(a):
        counts[x] = counts.get(x,0)+1
return sorted(counts)|return sorted(x for x in counts if counts[x] == len(lists))""","One or more sorted lists of node values.")
family(41,"nxt, k",cross(chains,[2,3,4]),"Include remainder:Reverse consecutive groups of k and also reverse any short tail.","Alternating groups:Reverse odd-numbered full groups of k and leave the rest alone.","Decide what to do with a short final block before appending it.",walk+"""
out = []
for i in range(0,len(order),k):
    part = order[i:i+k]
    if part:|if len(part)==k and i//k%2==0:
        part.reverse()
    out.extend(part)
return out""",lists+" Return traversal indices. Groups start at 1.")

grids=[[[1,0],[0,1]],[[1,1,1],[0,1,0],[1,1,1]],[[0]],[[1]],[[1,0,1],[1,0,0]],[[1,1],[1,1]],[[0,1,0],[1,0,1],[0,1,0]],[[1,0,1],[0,0,0],[1,0,1]],[[1,1,0,1],[1,0,0,0]],[[0,0,0],[0,1,0],[0,0,0]],[[0,0,0],[0,1,0],[0,1,0]]]
dirs="moves = [(0,1),(1,0),(0,-1),(-1,0)]\nm,n = len(g),len(g[0])\n"
flood="""seen = set()
sizes = []
for i in range(m):
    for j in range(n):
        if not g[i][j] or (i,j) in seen:
            continue
        todo = [(i,j)]
        area = 0
        while todo:
            x,y = todo.pop()
            if (x,y) in seen or not (0<=x<m and 0<=y<n) or not g[x][y]:
                continue
            seen.add((x,y))
            area += 1
            for a,b in moves:
                todo.append((x+a,y+b))
        sizes.append(area)
"""
family(42,"g",grids,"Coastal islands:Count islands using four-way adjacency.","Diagonal bridges:Count islands using eight-way adjacency.","Mark cells visited before exploring their neighbors.",dirs+"pass|moves += [(1,1),(-1,1),(1,-1),(-1,-1)]\n"+flood+"return len(sizes)","1 is land, 0 is water.")
family(43,"g",grids,"Largest ties:Count islands tied for maximum area.","Runner-up area:Return the second largest island area, counting ties.","Record the area of each component once.",dirs+flood+"return sizes.count(max(sizes)) if sizes else 0|return sorted(sizes)[-2] if len(sizes)>1 else 0","Four-way adjacency. 1 is land. Return 0 if missing.")
graphs=[(4,[[0,1],[1,2],[2,3]]),(3,[[0,1],[1,2],[2,0]]),(4,[[1,2],[2,3]]),(3,[]),(5,[[0,2],[1,3],[3,4]]),(4,[[0,1],[0,2],[1,3],[2,3]]),(1,[]),(3,[[0,1],[1,0]]),(4,[[0,1],[2,3],[3,2]]),(3,[[0,1],[0,2],[1,2]])]
graphlimit="Nodes 0 to n−1. Directed edges [u,v]."
family(44,"n, edges",graphs,"Reachable clone:Clone the subgraph reachable from node 0. Return its sorted edges.","Transpose clone:Clone the subgraph reachable from node 0, reversing all edges. Return its sorted edges.","Determine reachability before reversing any edges.", """
seen = {0}
for _ in range(n):
    for u,v in edges:
        if u in seen:
            seen.add(v)
return sorted([[u,v] for u,v in edges if u in seen])|return sorted([[v,u] for u,v in edges if u in seen])""",graphlimit+" Sort lexicographically.")
family(45,"g",grids,"Two coasts:Count cells draining to both coasts.","One coast only:Count cells draining to exactly one coast.","Traverse uphill from each coast to find its sources.",dirs+"""def reach(todo):
    seen = set(todo)
    while todo:
        i,j = todo.pop()
        for a,b in moves:
            x,y = i+a,j+b
            if 0<=x<m and 0<=y<n and g[x][y]>=g[i][j] and (x,y) not in seen:
                seen.add((x,y))
                todo.append((x,y))
    return seen
a = reach([(0,j) for j in range(n)]+[(i,0) for i in range(m)])
b = reach([(m-1,j) for j in range(n)]+[(i,n-1) for i in range(m)])
return len(a & b)|return len(a ^ b)""","Water moves in four directions to equal or lower heights. Top and left form coast A. Bottom and right form coast B.")
family(46,"g",grids,"Trapped cells:Count open cells cut off from every edge.","Escape cells:Count open cells that can reach an edge.","Flood from edge openings before counting the interior.",dirs+"""opened = [(i,j) for i in range(m) for j in range(n) if g[i][j]]
todo = [(i,j) for i,j in opened if i in (0,m-1) or j in (0,n-1)]
seen = set(todo)
while todo:
    i,j = todo.pop()
    for a,b in moves:
        x,y = i+a,j+b
        if 0<=x<m and 0<=y<n and g[x][y] and (x,y) not in seen:
            seen.add((x,y))
            todo.append((x,y))
return len(opened)-len(seen)|return len(seen)""","1 is open. Travel in four directions.")
topo="""need = [0]*n
adj = [[] for _ in range(n)]
for u,v in edges:
    need[v] += 1
    adj[u].append(v)
ready = [i for i in range(n) if not need[i]]
order = []
while ready:
    u = CHOICE
    ready.remove(u)
    order.append(u)
    for v in adj[u]:
        need[v] -= 1
        if need[v] == 0:
            ready.append(v)
"""
family(47,"n, edges",graphs,"Finishable courses:How many courses can you complete even if others are blocked by cycles?","Blocked courses:How many courses can never be completed?","Peel away available courses until the remaining graph has no source.",topo.replace("CHOICE","ready[-1]")+"return len(order)|return n-len(order)",graphlimit+" Complete u before v.")
family(48,"n, edges",graphs,"Earliest labels:Return the lexicographically smallest valid course order.","Latest labels:Return the lexicographically largest valid course order.","Select an available label after each removal.",topo.replace("CHOICE","min(ready)|u = max(ready)")+"return order if len(order)==n else []",graphlimit+" Complete u before v. Return [] on cycles.")
dsu="""parent = list(range(n))
def root(x):
    while parent[x] != x:
        parent[x] = parent[parent[x]]
        x = parent[x]
    return x
extra = []
for u,v in edges:
    a,b = root(u),root(v)
    if a != b:
        parent[a] = b
    else:
        extra.append([u,v])
"""
undirected="Nodes 0 to n−1. Undirected edges. Keep parallel edges."
family(49,"n, edges",graphs,"Forest check:Return whether the graph is acyclic, even if disconnected.","Tree check:Return whether the graph is a single tree.","Each successful union removes one component. A rejected edge closes a cycle.",dsu+"return not extra|return not extra and len(edges)==n-1",undirected)
family(50,"n, edges",graphs,"Isolated components:Count components with one node.","Nontrivial components:Count components with at least two nodes.","Group nodes by their final root, including isolated nodes.",dsu+"""sizes = [0]*n
for i in range(n):
    sizes[root(i)] += 1
return sizes.count(1)|return sum(1 for x in sizes if x>1)""",undirected)
family(51,"n, edges",graphs+[(3,[[0,1],[1,2],[2,0],[1,0]]),(4,[[1,2],[2,1],[0,1],[0,2]])],"First rejection:Return the first edge rejected when building a forest in input order.","Last rejection:Return the last edge rejected when building a forest in input order.","Reject an edge when its endpoints already share a root.",dsu+"return extra[0] if extra else []|return extra[-1] if extra else []",undirected+" Return [] if none.")
family(52,"s, edges",[('dcbaq'[:n],e) for n,e in graphs],"Smallest string:Return the smallest string reachable by any number of allowed swaps.","Largest string:Return the largest string reachable by any number of allowed swaps.","Within a connected component any permutation is possible.","n = len(s)\n"+dsu+"""pool = {}
for i,c in enumerate(s):
    pool.setdefault(root(i),[]).append(c)
for a in pool.values():
    a.sort(reverse=True)|a.sort()
return ''.join(pool[root(i)].pop() for i in range(n))""","Each edge gives two zero-based indices that can swap. Use lexicographic order.")
family(53,"n, edges, checks",[(n,e,[[0,i] for i in range(n)]) for n,e in graphs],"Forced matches:Count checks forced equal by the known equalities.","Allowed inequalities:Count checks that can individually be unequal.","Merge all known equalities before checking proposed pairs.",dsu+"return sum(root(a)==root(b) for a,b in checks)|return sum(root(a)!=root(b) for a,b in checks)","Edges are equalities between variables 0 to n−1. Each check is a pair.")
family(54,"accounts",strings,"Household sizes:Merge accounts sharing an email and return sorted counts of original accounts per group.","Unique emails:Merge accounts sharing an email and return sorted counts of distinct emails per group.","Join accounts with a common email before counting.", """n = len(accounts)
edges = []
owner = {}
for i,s in enumerate(accounts):
    for c in s:
        if c in owner:
            edges.append([i,owner[c]])
        owner[c] = i
"""+dsu+"""groups = {}
for i,s in enumerate(accounts):
    groups.setdefault(root(i),set()).add(i)|groups.setdefault(root(i),set()).update(s)
return sorted(len(g) for g in groups.values())""","Each account is a nonempty string. Each character is one email identifier.")
family(56,"a, k",cross([sorted(a) for a in nums],[1,2,3,4]),"Left insertion:Find the insertion position before all equal values.","Right insertion:Find the insertion position after all equal values.","Maintain a half-open search interval. Equality determines which half to keep.", """
l,r = 0,len(a)
while l<r:
    m = (l+r)//2
    if a[m] < k:|if a[m] <= k:
        l = m+1
    else:
        r = m
return l""","Sorted array. Return a zero-based position in O(log n).")
family(57,"g, target",cross([[[1,2],[2,3]],[[1,3],[5,7]],[[0,0],[1,1]],[[1,1,1]]],[0,1,2,3,4,6]),"Ceiling cell:Return coordinates of the first cell at least target.","Strict successor:Return coordinates of the first cell greater than target.","Map a flat midpoint back into row and column coordinates.", """
n = len(g[0])
l,r = 0,len(g)*n
while l<r:
    m = (l+r)//2
    if g[m//n][m%n]<target:|if g[m//n][m%n]<=target:
        l = m+1
    else:
        r = m
return [l//n,l%n] if l<len(g)*n else []""","Row-major order is nondecreasing. Zero-based [row,column] or [] if none.")
family(58,"a, h",[(a,len(a)+d) for a in nums if min(a)>0 for d in (0,1,3)],"Shared hours:Minimum integer speed to process all batches in h hours when leftover time can be shared.","Dedicated hours:Minimum integer speed to finish in h hours if each batch uses whole hours.","Binary search a monotone feasibility check. Decide where to round up.", """
l,r = 1,sum(a)
while l<r:
    m = (l+r)//2
    hours = (sum(a)+m-1)//m|hours = sum((x+m-1)//m for x in a)
    if hours<=h:
        r = m
    else:
        l = m+1
return l""","All sizes positive. h is at least the number of batches.")
rot = [a[k:]+a[:k] for a in [list(range(6)),[1,3,5,8],[2,3,4]] for k in range(len(a))]
pivot="""l,r = 0,len(a)-1
while l<r:
    m = (l+r)//2
    if a[m]>a[r]:
        l = m+1
    else:
        r = m
"""
family(59,"a",rot,"Undo by left shifts:Minimum single-position left rotations to restore sorted order.","Undo by right shifts:Minimum single-position right rotations to restore sorted order.","Find the pivot relative to the right endpoint.",pivot+"return l|return (-l)%len(a)","Distinct sorted integers rotated any number of times. Aim for O(log n).")
family(60,"a, k",cross(rot,[1,2,4,7]),"Rotated floor:Return the original array index of the greatest value ≤ k.","Rotated ceiling:Return the original array index of the smallest value ≥ k.","First find the pivot. Search in virtual sorted order and translate back.",pivot+"""p,n = l,len(a)
l,r = 0,n
while l<r:
    m = (l+r)//2
    if a[(m+p)%n]<=k:|if a[(m+p)%n]<k:
        l = m+1
    else:
        r = m
return (l-1+p)%n if l else -1|return (l+p)%n if l<n else -1""","Rotated strictly increasing array. Zero-based indices. Return -1 if absent.")
family(61,"log, t",cross([[[1,'a'],[3,'b'],[5,'c']],[[2,'s'],[5,'t']],[[1,'q']]],[0,1,2,3,4,5,6]),"Historical read:Return the value of the last write at or before t.","Scheduled read:Return the value of the first write at or after t.","Find the boundary between earlier and later writes.", """
l,r = 0,len(log)
while l<r:
    m = (l+r)//2
    if log[m][0]<=t:|if log[m][0]<t:
        l = m+1
    else:
        r = m
return log[l-1][1] if l else ''|return log[l][1] if l<len(log) else ''""","One key. Entries [time,value] in strictly increasing time order. Return '' if absent.")
family(62,"a, b",pairs,"Lower median:Return the lower middle value of the combined sorted order.","Upper median:Return the upper middle value of the combined sorted order.","Advance cursors until you reach the chosen middle rank.", """
i = j = 0
k = (len(a)+len(b)-1)//2|k = (len(a)+len(b))//2
for _ in range(k+1):
    if j==len(b) or i<len(a) and a[i]<=b[j]:
        value = a[i]
        i += 1
    else:
        value = b[j]
        j += 1
return value""","Sorted inputs. Use O(1) additional space.")


tree="A node is [value, left, right]. An empty tree is []."
def leaf(x): return [x,[],[]]
bsts=[[4,leaf(2),leaf(6)],[3,[1,[],leaf(2)],leaf(4)],[2,leaf(1),[]],[3,[2,leaf(1),[]],[]],[3,[],[5,leaf(4),leaf(6)]],leaf(5),[6,[3,leaf(2),leaf(5)],[8,leaf(7),leaf(9)]]]
trees=bsts+[[0,[1,[2,leaf(3),[]],[4,[],leaf(5)]],[]],[1,leaf(1),leaf(1)],[2,leaf(5),leaf(-3)],[-2,leaf(-1),leaf(-3)],[2,leaf(2),leaf(3)],[2,leaf(1),leaf(2)],[3,[2,[],leaf(4)],leaf(5)]]
family(63,"t",trees,"Mirror alternating levels:Swap children at every even depth, starting with the root at 0. Return the new tree.","Mirror odd levels:Swap children at every odd depth. Return the new tree.","Recurse with a depth counter and rebuild from the returned children.", """
def visit(t,d):
    if not t: return []
    x,l,r = t
    if d%2 == 0:|if d%2 == 1:
        l,r = r,l
    return [x,visit(l,d+1),visit(r,d+1)]
return visit(t,0)""",tree+" Root depth is 0.")
family(64,"t",trees,"Nearest leaf:Minimum number of nodes from root to any leaf.","Farthest leaf:Maximum number of nodes from root to any leaf.","Filter missing children before comparing candidate paths.", """
def depth(t):
    lengths = [depth(c) for c in t[1:] if c]
    return 1+min(lengths) if lengths else 1|return 1+max(lengths) if lengths else 1
return depth(t) if t else 0""",tree+" Return 0 if empty.")
height="""def height(t):
    if not t: return 0
    l,r = height(t[1]),height(t[2])
    UPDATE
    return 1+max(l,r)
"""
family(65,"t",trees,"Through root:Length in edges of the longest simple path containing the root.","Free endpoints:Length in edges of the longest simple path anywhere in the tree.","Combine heights at the node where the path turns.", "lengths = []\n"+height.replace("UPDATE","lengths.append(l+r)")+"height(t)\nreturn lengths[-1]|return max(lengths)",tree+" Nonempty.")
family(66,"t",trees,"Local imbalance:Count nodes where subtree heights differ by more than one.","Perfect splits:Count nodes whose child subtrees have the same height, including leaves.","Compare both child heights as the recursion returns.","gaps = []\n"+height.replace("UPDATE","gaps.append(abs(l-r))")+"height(t)\nreturn sum(x>1 for x in gaps)|return gaps.count(0)",tree)
tp=[(t,t) for t in trees]+[(t,t[1]) for t in trees if t[1]]+[(t,[t[0],t[2],t[1]]) for t in trees]+[(t,leaf(99)) for t in trees]
family(67,"a, b",tp,"Shape match:Do a and b have identical structure, ignoring values?","Mirror match:Is b the reflection of a, including values?","Both empty is a match. Decide which children to compare at each pair.", """
def same(x,y):
    if not x or not y: return x==y
    return same(x[1],y[1]) and same(x[2],y[2])|return x[0]==y[0] and same(x[1],y[2]) and same(x[2],y[1])
return same(a,b)""",tree+" Return a boolean.")
family(68,"a, b",tp,"Count copies:Count exact occurrences of subtree b in a.","Depth of match:Minimum depth of an exact copy of b in a, or -1.","Consider every node as a possible root and compare the entire structure.", """
hits = []
def visit(t,d):
    if not t: return
    if t == b: hits.append(d)
    visit(t[1],d+1)
    visit(t[2],d+1)
visit(a,0)
return len(hits)|return min(hits) if hits else -1""",tree+" b is nonempty. Root depth 0.")
def values(t):
    return values(t[1])+[t[0]]+values(t[2]) if t else []
family(69,"t, a, b",[(t,a,b) for t in bsts for a in values(t) for b in values(t) if a<=b],"Split value:Return the value of the lowest common ancestor of a and b.","Split depth:Return the depth of the lowest common ancestor of a and b.","Descend only while both keys lie on the same side.", """
d = 0
while not a<=t[0]<=b:
    t = t[1] if b<t[0] else t[2]
    d += 1
return t[0]|return d""",tree+" Strict BST. Both keys exist, a ≤ b. Root depth 0.")
levels="""level = [t]
out = []
while level:
    row = [node[0] for node in level]
    UPDATE
    level = [c for node in level for c in node[1:] if c]
return out"""
family(70,"t",trees,"Zigzag rows:Return rows from the root down. Read odd depths right to left.","Bottom up:Return rows from leaves toward the root, deepest level first. Keep left-to-right order within levels.","Build each next level from the children in their original order.",levels.replace("UPDATE","out.append(row[::-1] if len(out)%2 else row)|out.insert(0,row)"),tree+" Nonempty. Root depth 0.")
family(71,"t",trees,"Left outline:Return the leftmost value at every depth.","Right outline:Return the rightmost value at every depth.","Process one entire level before selecting its visible node.",levels.replace("UPDATE","out.append(row[0])|out.append(row[-1])"),tree+" Nonempty. Return root first.")
family(72,"t",trees,"Strict records:Count nodes strictly larger than every ancestor.","Shared records:Count nodes at least as large as every ancestor.","Carry the maximum along the current path, separately for each branch.", """
def dfs(t,high):
    if not t: return 0
    x,l,r = t
    good = x>high|good = x>=high
    return int(good)+dfs(l,max(x,high))+dfs(r,max(x,high))
return dfs(t,-float('inf'))""",tree+" Count the root.")
family(73,"t",trees,"Left duplicates:Validate a BST allowing equality only in a node’s left subtree.","Right duplicates:Validate a BST allowing equality only in a node’s right subtree.","Propagate ancestor bounds, with one endpoint inclusive.", """
def valid(t,lo,hi):
    if not t: return True
    x,l,r = t
    ok = lo<x<=hi|ok = lo<=x<hi
    return ok and valid(l,lo,x) and valid(r,x,hi)
return valid(t,-float('inf'),float('inf'))""",tree+" Return a boolean.")
family(74,"t, k",[(t,k) for t in bsts for k in range(1,len(values(t))+1)],"Smallest ranks:Return the sum of the k smallest values.","Largest ranks:Return the sum of the k largest values.","In-order traversal of a BST visits the keys in increasing order.", """
def visit(t):
    if not t: return []
    return visit(t[1])+[t[0]]+visit(t[2])
a = visit(t)
return sum(a[:k])|return sum(a[-k:])""",tree+" Valid BST. 1 ≤ k ≤ node count.")
def pre(t): return [t[0]]+pre(t[1])+pre(t[2]) if t else []
family(75,"preorder, inorder",[(pre(t),values(t)) for t in bsts],"Postorder:Return the postorder traversal of the reconstructed tree.","Reflected preorder:Return preorder after mirroring the reconstructed tree.","Locate each preorder root in inorder to obtain the size of its left subtree.", """
def build(p,i):
    if not p: return []
    k = i.index(p[0])
    a = build(p[1:k+1],i[:k])
    b = build(p[k+1:],i[k+1:])
    return a+b+[p[0]]|return [p[0]]+b+a
return build(preorder,inorder)""","Valid traversals. Keys are distinct.")
family(76,"t",trees,"Rooted gain:Maximum path sum starting at the root and descending any number of edges.","Any path:Maximum sum on a simple path between any two nodes, possibly identical.","A path passed to a parent can extend at most one child branch.", """
best = []
def gain(t):
    if not t: return 0
    x,l,r = t
    a,b = max(0,gain(l)),max(0,gain(r))
    best.append(a+x+b)
    return x+max(a,b)
root = gain(t)
return root|return max(best)""",tree+" Nonempty. Use at least one node.")
family(77,"t",trees+[[]],"Root first:Serialize in preorder with # for each absent child.","Root last:Serialize in postorder with # for each absent child.","Emit a marker for every missing link so that shape is recoverable.", """
def encode(t):
    if not t: return ['#']
    a,b = encode(t[1]),encode(t[2])
    return [str(t[0])]+a+b|return a+b+[str(t[0])]
return ','.join(encode(t))""",tree+" Return one comma-separated string without spaces.")
family(78,"a, k",cross(nums,[1,2,3]),"All arrivals:After each arrival report the kth largest value, counting copies.","Unique arrivals:After each arrival report the kth largest distinct value.","Keep at most k candidates and ignore copies only if uniqueness is required.", """
top, out = [], []
for x in a:
    if True:|if x not in top:
        top.append(x)
        top.sort(reverse=True)
        top = top[:k]
    out.append(top[-1] if len(top)==k else -1)
return out""","Nonnegative numbers. Report -1 until enough values exist. 1 ≤ k ≤ 20.")
family(79,"a",nums,"Heaviest duel:Repeatedly smash the two heaviest stones. Return the final weight.","Extremes duel:Repeatedly smash the heaviest and lightest stones. Return the final weight.","Remove two stones before reinserting a positive difference.", """
while len(a)>1:
    a.sort()
    x = a.pop()
    y = a.pop()|y = a.pop(0)
    if x>y: a.append(x-y)
return a[0] if a else 0""","Replace each pair by the absolute difference. Discard zeros. Return 0 if empty.")
points=[[[0,3],[2,2],[3,1],[1,4]],[[3,3],[-1,4],[0,5]],[[1,2],[2,1],[0,3]],[[2,2],[4,0],[0,0]],[[1,1],[2,2],[3,3]],[[1,0],[0,-1],[-1,0]]]
family(80,"points, k",cross(points,[1,2,3]),"Straight line:Return the k nearest points to the origin by Euclidean distance.","City blocks:Return the k nearest points to the origin by Manhattan distance.","Sort by a distance key followed by coordinates. Squaring avoids square roots.", """
def key(p):
    x,y = p
    return (x*x+y*y,x,y)|return (abs(x)+abs(y),x,y)
return sorted(points,key=key)[:k]""","Nearest first. Break ties by smaller x, then smaller y.")
family(81,"a, k",[(a,k) for a in signed for k in range(1,len(a)+1)],"Rank with ties:Return the kth largest value with duplicates counted.","Distinct rank:Return the kth largest distinct value. Return -1 when missing.","Choose whether to remove repeated keys before selecting a rank.", """
values = sorted(a)|values = sorted(set(a))
return values[-k] if k<=len(values) else -1""","k is one-based.")
family(82,"s, k",cross(words,[1,2,3]),"Free order:Find minimum time to finish all tasks in any order.","Fixed order:Find minimum time if tasks must run in input order.","Compare the gaps forced by the most frequent tasks with tracking each task’s next legal time.", """
counts = [s.count(c) for c in set(s)]
f = max(counts)
bound = (f-1)*(k+1)+counts.count(f)
ready = {}
time = 0
for c in s:
    time = max(time,ready.get(c,0))+1
    ready[c] = time+k
return max(len(s),bound)|return time""","One character per unit task. Leave k entire slots between equal tasks. s is nonempty.")
family(83,"posts, k",cross(words,[1,2,3]),"Latest posts:Return indices of the k newest posts.","Diverse feed:Return indices of the k newest posts using each author at most once.","Scan backward and decide whether an author is still eligible.", """
out = []
seen = set()
for i in range(len(posts)-1,-1,-1):
    if True:|if posts[i] not in seen:
        seen.add(posts[i])
        out.append(i)
        if len(out)==k: break
return out""","One character per author in chronological order. Newest first. Return fewer if necessary. k ≥ 1.")
family(84,"a",signed,"Lower stream median:After each insertion return the lower median of all arrivals so far.","Upper stream median:After each insertion return the upper median of all arrivals so far.","Even prefix lengths have two middle ranks.", """
seen, out = [], []
for x in a:
    seen.append(x)
    seen.sort()
    out.append(seen[(len(seen)-1)//2])|out.append(seen[len(seen)//2])
return out""","Return the list of medians in arrival order. n ≤ 200.")


family(85,"a, k",cross(nums,[1,2,3]),"Exact size:Return all subsets of indices with exactly k members.","At most k:Return all subsets of indices of size at most k, including the empty subset.","Generate increasing indices so each subset occurs once.", """
out = []
def visit(i,path):
    if len(path)==k:|if len(path)<=k:
        out.append(path)
    if len(path)<k:
        for j in range(i,len(a)):
            visit(j+1,path+[j])
visit(0,[])
return out""","n ≤ 10. Return increasing zero-based index lists in lexicographic order.")
coins=[[1,2,3],[2,3],[1,3,4],[2,5],[3,4,6],[1],[5],[2,4]]
family(86,"a, target",cross(coins,[3,5,6,7]),"Reusable candidates:List combinations summing to target with unlimited reuse.","Single-use candidates:List combinations summing to target with no reuse.","Pass the first permitted candidate index into each recursive call.", """
out = []
def go(i,left,path):
    if left==0:
        out.append(path)
    for j in range(i,len(a)):
        if a[j]<=left:
            go(j,left-a[j],path+[a[j]])|go(j+1,left-a[j],path+[a[j]])
go(0,target,[])
return out""","Distinct positive candidates in sorted order. Return sorted combinations in lexicographic order. target ≤ 12.")
family(87,"s",words,"Unrestricted:Count distinct permutations of s.","Separate duplicates:Count distinct permutations of s with no equal neighbors.","At each step try each remaining distinct character once.", """
def go(rest,last):
    if not rest: return 1
    total = 0
    for c in set(rest):
        if True:|if c!=last:
            total += go(rest.replace(c,'',1),c)
    return total
return go(s,'')""","At most 8 characters.")
family(88,"a",nums,"Unique sums:Count distinct sums achievable by subsets including the empty set.","Unique subsets:Count distinct multisets achievable by subsets including the empty set.","Deduplicate by the requested identity after each number.", """
states = {0}|states = {()}
for x in sorted(a):
    states.update([s+x for s in states])|states.update([s+(x,) for s in states])
return len(states)""","Copies may be selected independently. n ≤ 12.")
family(89,"a, k",cross([a for a in nums if min(a)>0],[2,3,4,5]),"Value combinations:Count distinct multisets summing to k.","Position combinations:Count subsets of indices summing to k.","Skip equal sibling choices only when copies are interchangeable.", """
a = sorted(a)
def go(i,left):
    if left==0: return 1
    count = 0
    for j in range(i,len(a)):
        if j>i and a[j]==a[j-1]: continue|pass
        if a[j]<=left: count += go(j+1,left-a[j])
    return count
return go(0,k)""","Positive values. Use each position at most once. n ≤ 15.")
boards2=[['ab','bc'],['aa','ba'],['abc','cba'],['ab','ca'],['a'],['aa','aa'],['ab','cd'],['bb','ba']]
search="""def find(word):
    def go(i,j,k,used):
        if k==len(word): return True
        if not (0<=i<len(g) and 0<=j<len(g[0])): return False
        if (i,j) in used or g[i][j]!=word[k]: return False
        for a,b in moves:
            if go(i+a,j+b,k+1,used+[(i,j)]): return True
        return False
    return any(go(i,j,0,[]) for i in range(len(g)) for j in range(len(g[0])))
"""
boardinfo="Grid rows are strings. Do not reuse a cell within a word."
family(90,"g, word",cross(boards2,['ab','ac','aa','aba','abcd','bb']),"Side moves:Can you spell word using only horizontal and vertical steps?","Corner moves:Can you spell word when diagonal steps are also allowed?", "Track visited cells separately for each candidate path.",dirs+"pass|moves += [(1,1),(1,-1),(-1,1),(-1,-1)]\n"+search+"return find(word)",boardinfo+" Return a boolean.")
family(91,"s",words,"Fewest pieces:Minimum number of palindromic pieces covering s in order.","Partition count:Count all ways to split s into palindromic pieces.","Try each possible final palindrome and reuse results for the preceding prefix.", """
dp = [0]|dp = [1]
for j in range(1,len(s)+1):
    choices = [dp[i] for i in range(j) if s[i:j]==''.join(reversed(s[i:j]))]
    dp.append(1+min(choices))|dp.append(sum(choices))
return dp[-1]""","Nonempty pieces. Count partitions of the empty string as one.")
family(92,"digits",["22","23","777","72","222","292","89","33","99"],"Keypad strings:Count all possible letter strings.","No double taps:Count possible strings without equal adjacent letters.","Track how many prefixes end with each letter.", """
keys = ['abc','def','ghi','jkl','mno','pqrs','tuv','wxyz']
dp = {'':1}
for d in digits:
    nxt = {}
    for c in keys[int(d)-2]:
        nxt[c] = sum(dp.values())|nxt[c] = sum(dp.values())-dp.get(c,0)
    dp = nxt
return sum(dp.values())""","Digits 2–9 map in order to abc, def, ghi, jkl, mno, pqrs, tuv, wxyz. Pick one letter per digit.")
family(93,"n, k",[(n,k) for n in range(1,7) for k in range(n)],"Fixed queen:Count solutions with a queen in column k of the top row.","Forbidden square:Count solutions where the top row cannot use column k.","Constrain the top row, then reject occupied columns and diagonals.", """
def go(cols):
    r = len(cols)
    if r==n: return 1
    count = 0
    for c in range(n):
        if r==0 and c!=k: continue|if r==0 and c==k: continue
        if all(c!=v and abs(c-v)!=r-i for i,v in enumerate(cols)):
            count += go(cols+[c])
    return count
return go([])""","Place n nonattacking queens on an n×n board. Columns start at 0. n ≤ 8.")
family(94,"words, q",cross(strings,["a","b","ab","ea"]),"Prefix frequency:Count inserted words beginning with q.","Exact frequency:Count inserted words equal to q.","Store the count passing through each node separately from the terminal count.", """
root = {}
for word in words:
    node = root
    for c in word:
        node = node.setdefault(c,{})
        node['#'] = node.get('#',0)+1
    node['!'] = node.get('!',0)+1
node = root
for c in q:
    node = node.get(c,{})
return node.get('#',0)|return node.get('!',0)""","Nonempty lowercase words and query. Include duplicate insertions.")
family(95,"words, p",cross(strings,["a.",".a","..","a","..."]),"Whole wildcard:Count words matching all of p exactly.","Wildcard prefix:Count words beginning with a match for p.","Distinguish matching all pattern characters from consuming the whole word.", """
total = 0
for w in words:
    if len(w)==len(p):|if len(w)>=len(p):
        total += all(x=='.' or x==y for x,y in zip(p,w))
return total""","Each dot matches one character. Include duplicate words.")
family(96,"g, words",[(g,['ab','aa','ba','ac','aba','aaa','b']) for g in boards2],"Discover words:Return all dictionary words spellable in the grid.","Missing words:Return dictionary words that cannot be spelled in the grid.","Search from every possible first letter. Share work across common prefixes for larger dictionaries.",dirs+search+"return sorted(w for w in words if find(w))|return sorted(w for w in words if not find(w))",boardinfo+" Four-way movement. Return results sorted. Words are distinct.")
family(97,"start, end, words",[('aa','bb',a) for a in [['ab'],['ba','bb'],['bb'],['ab','ba','bb'],['aa','ab','bb'],['ac','bc','bb'],['ac','bc'],['aa','ba'],['ab','ba']]],"Dictionary only:Minimum number of single-letter changes from start to end. Every new word must be listed.","Free final step:Minimum single-letter changes when only intermediate words must be listed.","Explore the unweighted graph in breadth-first order. Decide whether to add the destination.", """
allowed = set(words)
pass|allowed.add(end)
todo = [(start,0)]
i = 0
while i<len(todo):
    s,d = todo[i]
    i += 1
    if s==end: return d
    for w in list(allowed):
        if sum(x!=y for x,y in zip(w,s))==1:
            allowed.remove(w)
            todo.append((w,d+1))
return -1""","Equal-length words. Return -1 if unreachable.")
family(98,"points",points,"Total cable:Minimize total cable length to connect all points.","Cable limit:Minimize the longest individual cable required for connectivity.","Grow a minimum spanning tree with the cheapest crossing edge. Inspect its selected weights.", """
cost = [float('inf')]*len(points)
cost[0] = 0
used = set()
edges = []
while len(used)<len(points):
    w,i = min((v,i) for i,v in enumerate(cost) if i not in used)
    used.add(i)
    edges.append(w)
    x,y = points[i]
    for j,(u,v) in enumerate(points):
        cost[j] = min(cost[j],abs(x-u)+abs(y-v))
return sum(edges)|return max(edges)""","Complete graph. Each cable has Manhattan length. At least one point.")
weighted=[(n,[[a,b,i%3+1] for i,(a,b) in enumerate(e)]) for n,e in graphs]+[(4,[[0,1,1],[1,2,1],[2,3,1],[0,3,8]])]
relax="""dist = [0]+[float('inf')]*(n-1)
for _ in range(ROUNDS):
    nxt = dist[:]
    for u,v,w in edges:
        nxt[v] = min(nxt[v],dist[u]+w)
    dist = nxt
"""
weights="Directed edges [from,to,cost]. Nodes 0 to n−1. Costs are positive."
family(99,"n, edges",weighted,"All receivers:Time for a signal from 0 to reach everyone, or -1 if impossible.","Reachable receivers:Latest first-arrival time among reachable nodes including 0.","Compute shortest arrivals first. Handle infinity before taking a maximum.",relax.replace("ROUNDS","n-1")+"""return -1 if max(dist)==float('inf') else max(dist)|return max(v for v in dist if v<float('inf'))""",weights)
family(100,"g",grids+[[[0,4],[1,2]],[[0,4,1],[5,2,3]]],"Flood threshold:Minimum water level that connects opposite corners when only cells at or below it are usable.","Steepest step:Minimize the largest absolute change in height along a path between opposite corners.","Flood from the start for increasing candidate thresholds.",dirs+"""for h in range(max(map(max,g))+1):
    if g[0][0]>h: continue|pass
    seen = {(0,0)}
    todo = [(0,0)]
    while todo:
        i,j = todo.pop()
        if (i,j)==(m-1,n-1): return h
        for a,b in moves:
            x,y = i+a,j+b
            if 0<=x<m and 0<=y<n and (x,y) not in seen:
                if g[x][y]<=h:|if abs(g[x][y]-g[i][j])<=h:
                    seen.add((x,y))
                    todo.append((x,y))""","Top left to bottom right. Four directions. Heights 0 to 100. A path with no steps has step cost 0.")
family(101,"words",strings+[['ab','ac'],['a','ba'],['ab','ba'],['za','zb','ca','cb'],['abc','ab']],"Earliest alphabet:Return the lexicographically smallest alphabet consistent with a sorted dictionary.","Latest alphabet:Return the lexicographically largest alphabet consistent with a sorted dictionary.","Only the first differing character imposes an order. Reject a longer word before its own prefix.", """
need = {c:set() for w in words for c in w}
for a,b in zip(words,words[1:]):
    if a!=b and a.startswith(b): return ''
    for x,y in zip(a,b):
        if x!=y:
            need[y].add(x)
            break
out = ''
while need:
    ready = [c for c in need if not need[c]]
    if not ready: return ''
    c = min(ready)|c = max(ready)
    out += c
    del need[c]
    for deps in need.values(): deps.discard(c)
return out""","Use each observed character once. Break ties by normal alphabetical order. Return '' if impossible.")
family(102,"n, edges, k",[(n,e,k) for n,e in weighted if n>1 for k in (0,1,2)],"Stop budget:Lowest cost from 0 to n−1 with at most k intermediate stops.","Flight budget:Lowest cost from 0 to n−1 with at most k flights.","Each relaxation round permits one additional flight. Read only the previous round.",relax.replace("ROUNDS","k+1):|for _ in range(k")+"return -1 if dist[-1]==float('inf') else dist[-1]",weights+" Return -1 if impossible.")


family(103,"n",list(range(12)),"One or two:Count ordered climbs totaling n with strides 1 and 2.","One or three:Count ordered climbs totaling n with strides 1 and 3.","Classify each climb by its final stride.", """
dp = [1]
jump = 2|jump = 3
for i in range(1,n+1):
    dp.append(dp[-1]+(dp[i-jump] if i>=jump else 0))
return dp[n]""","0 ≤ n ≤ 30. Count the empty climb once.")
family(104,"cost",[a for a in nums if len(a)>1],"Flexible start:Minimum total cost when starting on step 0 or 1.","Fixed start:Minimum total cost when required to start on step 0.","Initialize the first two reachable costs according to where you may start.", """
a = cost[0]
b = cost[1]|b = a+cost[1]
for x in cost[2:]:
    a,b = b,min(a,b)+x
return min(a,b)""","Nonnegative costs. Pay on landing including your start. Move 1 or 2 steps to reach index len(cost).")
family(105,"a",nums,"One guard:Maximize the sum of selected houses with at least one skipped house between selections.","Two guards:Maximize the sum with at least two skipped houses between selections.","If you take this house, look back past every forbidden neighbor.", """
dp = [0]
gap = 1|gap = 2
for i,x in enumerate(a):
    dp.append(max(dp[-1],x+dp[max(0,i-gap)]))
return dp[-1]""","Houses are in a row. Values are nonnegative.")
family(106,"a",nums,"Circular block:Maximize the sum of nonadjacent houses around a circle.","Broken link:Maximize the sum when the link between first and last has been removed.","For a circle, consider excluding each endpoint in turn.", """
def linear(row):
    a = b = 0
    for x in row:
        a,b = b,max(b,a+x)
    return b
if len(a)<2: return sum(a)
return max(linear(a[1:]),linear(a[:-1]))|return linear(a)""","No adjacent picks. Nonnegative values. A single house may be selected.")
pal="""found = []
for i in range(len(s)):
    for j in range(i+1,len(s)+1):
        w = s[i:j]
        if w==''.join(reversed(w)):
            found.append(w)
"""
family(107,"s",words,"Earliest palindrome:Return the longest palindromic substring. Prefer earlier starts.","Latest palindrome:Return the longest palindromic substring. Prefer later starts.","Compare lengths as you expand around each possible center. Consider even lengths too.",pal+"return max(found,key=len)|return max(found[::-1],key=len)","Nonempty s, length ≤ 60.")
family(108,"s",words,"Distinct palindromes:Count distinct nonempty palindromic substrings.","Repeat occurrences:Count palindromic substring occurrences beyond the first occurrence of each distinct value.","Track both position counts and distinct text.",pal+"return len(set(found))|return len(found)-len(set(found))","Length ≤ 60. Include overlapping occurrences.")
family(109,"s",["10","11","101","230","27","2626","123","19","00","110","202","303","226","1026"],"Standard alphabet:Count decodings with codes 1 through 26.","Short alphabet:Count decodings with codes 1 through 20.","Count valid last codes of one or two digits. A zero cannot start a code.", """
limit = 26|limit = 20
dp = [1]
for i,c in enumerate(s):
    ways = dp[-1] if c!='0' else 0
    if i and 10<=int(s[i-1:i+1])<=limit: ways += dp[-2]
    dp.append(ways)
return dp[-1]""","Digit string. No leading zero in any code.")
family(110,"coins, k",cross(coins,[3,4,6,7,8]),"Refillable wallet:Minimum number of coins summing to k. Reuse each denomination freely.","Limited wallet:Minimum number of coins summing to k. Each coin may be used once.","Iteration direction decides whether the same coin can contribute twice.", """
dp = [0]+[k+1]*k
for x in coins:
    for i in range(x,k+1):|for i in range(k,x-1,-1):
        dp[i] = min(dp[i],1+dp[i-x])
return dp[k] if dp[k]<=k else -1""","Distinct positive coins. Return -1 if unreachable.")
family(111,"a",signed,"Maximum product:Largest product of a nonempty contiguous slice.","Minimum product:Smallest product of a nonempty contiguous slice.","A negative factor can swap the smallest and largest ending products.", """
low = high = best = a[0]
for x in a[1:]:
    choices = [x,low*x,high*x]
    low,high = min(choices),max(choices)
    best = max(best,high)|best = min(best,low)
return best""","Nonempty integer array. Products fit in 32 bits.")
family(112,"s, words",cross(words,[['a','b','ab'],['a','aa','aaa'],['ab','ba','c','abc'],['abc','a','bc','b','c']]),"Shortest segmentation:Minimum dictionary words whose concatenation is s.","Longest segmentation:Maximum dictionary words whose concatenation is s.","For each prefix evaluate all dictionary words that could end it.", """
dp = [0]
for i in range(1,len(s)+1):
    options = [dp[j]+1 for j in range(i) if dp[j]>=0 and s[j:i] in words]
    dp.append(min(options) if options else -1)|dp.append(max(options) if options else -1)
return dp[-1]""","Word reuse is allowed. Return -1 if impossible.")
family(113,"a",signed,"Strict increase:Length of the longest strictly increasing subsequence.","Nondecreasing:Length of the longest subsequence allowing equal consecutive values without decreases.","Compute the best length ending at each index. Equal values separate the rules.", """
dp = [1]*len(a)
for i,x in enumerate(a):
    for j in range(i):
        if a[j]<x:|if a[j]<=x:
            dp[i] = max(dp[i],dp[j]+1)
return max(dp)""","1 ≤ length ≤ 500. Elements may be skipped.")
family(114,"a",nums+[[1,1,1,3],[1,2,3,6]],"Equal sums:Can all entries be partitioned into two groups of equal sum?","Equal teams:Can both sums and group sizes be equal simultaneously?","Track achievable sums with their subset cardinalities.", """
seen = {(0,0)}
for x in a:
    seen.update([(s+x,n+1) for s,n in seen])
total = sum(a)
return any(2*s==total for s,n in seen)|return any(2*s==total and 2*n==len(a) for s,n in seen)""","Nonnegative integers. Empty groups allowed. Return a boolean.")
family(115,"m, n",[(m,n) for m in range(1,6) for n in range(1,6)],"Street grid:Count paths using only right and down steps.","Diagonal shortcut:Count paths allowing right, down and down-right diagonal steps.","Sum contributions from permitted predecessor cells only.", """
dp = [[0]*n for _ in range(m)]
dp[0][0] = 1
for i in range(m):
    for j in range(n):
        if i: dp[i][j] += dp[i-1][j]
        if j: dp[i][j] += dp[i][j-1]
        pass|if i and j: dp[i][j] += dp[i-1][j-1]
return dp[-1][-1]""","From top left to bottom right in an m×n grid. Dimensions 1 through 12.")
two_strings=cross(words[:8],['aba','ab','ace','abba','ba','abc','aa',''])
family(116,"a, b",two_strings,"Shared subsequence:Find the longest sequence common to both strings, allowing gaps.","Shared substring:Find the longest consecutive slice common to both strings.","Consider what a mismatch does to a partial match.", """
dp = [0]*(len(b)+1)
best = 0
for x in a:
    row = [0]
    for j,y in enumerate(b):
        miss = max(dp[j+1],row[-1])|miss = 0
        row.append(dp[j]+1 if x==y else miss)
    best = max(best,max(row))
    dp = row
return best""","Return the length, or 0.")
family(117,"prices",nums+[[1,2,3,0,2],[1,4,3,1,5],[1,5,1,4,1,6]],"One-day cooldown:Maximize profit with one full rest day after each sale.","Two-day cooldown:Maximize profit with two full rest days after each sale.","When buying, use the best cash from before the cooldown.", """
rest = 1|rest = 2
cash = [0]
hold = -prices[0]
for i,x in enumerate(prices):
    cash.append(max(cash[-1],hold+x))
    hold = max(hold,cash[max(0,i-rest)]-x)
return cash[-1]""","Hold at most one share. Unlimited trades. No short selling.")
family(118,"coins, k",cross(coins,[0,3,4,5,7]),"Combinations:Count multisets of coins summing to k.","Ordered payments:Count ordered sequences of coins summing to k.","Outer loop order determines whether rearrangements count separately.", """
dp = [1]+[0]*k
for x in coins:|for i in range(1,k+1):
    for i in range(x,k+1):|for x in coins:
        if i>=x: dp[i] += dp[i-x]
return dp[k]""","Distinct positive denominations. Unlimited reuse. One empty payment makes zero.")
family(119,"a, target",cross(nums+[[0,0,1],[0,1,2,3]],[0,1,2,-1]),"Signed choices:Count assignments of + or − to every position that reach target.","Optional terms:Count assignments of +, − or skip to every position that reach target.","For each running sum, distribute its count across every permitted action.", """
dp = {0:1}
for x in a:
    nxt = {}
    for s,count in dp.items():
        for v in (s+x,s-x):|for v in (s+x,s-x,s):
            nxt[v] = nxt.get(v,0)+count
    dp = nxt
return dp.get(target,0)""","Treat actions on zero as different choices.")
family(120,"a, b, s",[('ab','cd','abcd'),('ab','cd','acbd'),('ab','cd','cadb'),('aa','bb','aabb'),('aa','aa','aaaa'),('ab','ac','aabc'),('ab','cd','badc'),('a','b','ab'),('a','b','ba')],"Free interleaving:Can s be formed by interleaving all of a and b, preserving each internal order?","Alternating sources:Can s be formed by strictly alternating letters from a and b, starting with either?","Track how many characters have been used from each source and whether a source may repeat.", """
states = {(0,0,'')}
for c in s:
    nxt = set()
    for i,j,last in states:
        allow = True|allow = False
        if i<len(a) and a[i]==c and (allow or last!='a'): nxt.add((i+1,j,'a'))
        if j<len(b) and b[j]==c and (allow or last!='b'): nxt.add((i,j+1,'b'))
    states = nxt
return bool(states) and len(a)+len(b)==len(s)""","Use all source characters once. Return a boolean.")
family(121,"g",grids+[[[1,2,5],[4,3,6]],[[1,2,4],[1,3,2]]],"Side paths:Longest strictly increasing path with four-way steps.","Diagonal paths:Longest strictly increasing path with eight-way steps.","Process lower cells before higher ones so earlier lengths are final.",dirs+"""pass|moves += [(1,1),(1,-1),(-1,1),(-1,-1)]
dp = {}
for v,i,j in sorted((g[i][j],i,j) for i in range(m) for j in range(n)):
    best = 1
    for a,b in moves:
        x,y = i+a,j+b
        if (x,y) in dp and g[x][y]<v:
            best = max(best,dp[x,y]+1)
    dp[i,j] = best
return max(dp.values())""","Nonempty grid. Return length in cells.")
family(122,"s, t",two_strings,"Gaps allowed:Count subsequences of s equal to t.","Adjacent only:Count contiguous occurrences of t in s, including overlaps.","An existing partial count survives a skipped character only when gaps are allowed.", """
dp = [1]+[0]*len(t)
count = 0
for x in s:
    for j in range(len(t),0,-1):
        add = dp[j-1] if x==t[j-1] else 0
        dp[j] += add|dp[j] = add
    count += dp[-1]
return dp[-1]|return count if t else 1""","Count index choices. An empty target counts once.")
family(123,"a, b",two_strings,"Replace allowed:Minimum edits to convert a into b by inserting, deleting or replacing a character.","No substitution:Minimum edits using insertions and deletions only.","A mismatch costs either one replacement or a deletion plus insertion.", """
dp = list(range(len(b)+1))
cost = 1|cost = 2
for i,x in enumerate(a):
    row = [i+1]
    for j,y in enumerate(b):
        row.append(min(row[-1]+1,dp[j+1]+1,dp[j]+(0 if x==y else cost)))
    dp = row
return dp[-1]""","Each permitted edit costs one.")
family(124,"a",nums,"Maximum payout:Maximize total payout by choosing a removal order.","Minimum payout:Minimize total payout by choosing a removal order.","Choose the final removal in an interval so its outer neighbors are known.", """
a = [1]+a+[1]
n = len(a)
dp = [[0]*n for _ in a]
for gap in range(2,n):
    for i in range(n-gap):
        j = i+gap
        scores = [dp[i][k]+dp[k][j]+a[i]*a[k]*a[j] for k in range(i+1,j)]
        dp[i][j] = max(scores)|dp[i][j] = min(scores)
return dp[0][-1]""","Remove every balloon. Earn its value times the values of both nearest surviving neighbors. Missing neighbors are 1.")
family(125,"s, p",cross(words,['a*','a*b','.*','..','ab*','b*a*','a.a']),"Full match:Does the pattern match the entire string?","Prefix match:Does the pattern match any prefix, including empty?","For a starred token allow zero copies or consume one matching character and stay on it.", """
states = {0}
j = 0
while j<len(p):
    star = j+1<len(p) and p[j+1]=='*'
    nxt = set()
    for i in states:
        if star: nxt.add(i)
        while i<len(s) and p[j] in ('.',s[i]):
            i += 1
            nxt.add(i)
            if not star: break
    states = nxt
    j += 2 if star else 1
return len(s) in states|return bool(states)""","A dot matches one character. A star repeats the preceding token zero or more times. Patterns are valid.")


family(126,"a",signed+[[5,-3,5],[2,-7,3,2]],"Linear slice:Maximum sum of a nonempty contiguous slice.","Circular slice:Maximum sum of a nonempty slice when the last element connects to the first.","A wrapping slice excludes a minimum-sum interval. Watch out for an empty complement.", """
hi = lo = best = worst = a[0]
for x in a[1:]:
    hi,lo = max(x,x+hi),min(x,x+lo)
    best,worst = max(best,hi),min(worst,lo)
return best|return best if best<0 else max(best,sum(a)-worst)""","No index may appear twice.")
jumps=nums+[[1,0,2],[2,0,0,1],[3,0,2,0],[2,1,1,0,0],[3,1,0],[4,0,0,0],[1,0,0]]
jumpcode="""dist = [-1]*len(a)
dist[0] = 0
for i,x in enumerate(a):
    if dist[i]<0: continue
    for j in range(i+1,min(i+x+1,len(a))):|for j in [i+x] if x and i+x<len(a) else []:
        if dist[j]<0 or dist[j]>dist[i]+1:
            dist[j] = dist[i]+1
"""
for rank,goal,end in [(127,"Can you reach the last index?","return dist[-1]>=0"),(128,"Return the fewest jumps to the last index or -1.","return dist[-1]")]:
    family(rank,"a",jumps,"Flexible jumps:"+goal+" Jump forward by up to a[i].","Exact jumps:"+goal+" Jump forward by exactly a[i].","Record which indices are reachable before expanding them.",jumpcode+end,"Start at index 0. Zero means stuck. No overshooting. n ≤ 500.")
family(129,"net",signed+[[0,-1,1],[0,0,0],[1,-1,2,-2]],"Valid starts:Return all zero-based starting indices allowing a complete lap.","Reserve fuel:Return the minimum initial fuel needed for a lap from each index.","The lowest prefix sum along a lap determines the necessary reserve.", """
out = []
for i in range(len(net)):
    low = tank = 0
    for x in net[i:]+net[:i]:
        tank += x
        low = min(low,tank)
    if low==0: out.append(i)|out.append(-low)
return out""","Travel right, wrapping around. Add each net change once. Tank must stay nonnegative. Start empty unless computing reserves. n ≤ 500.")
family(130,"a, k",cross(nums+[[1,3,5],[1,2,3,4,5,6],[1,1,2,2,3,3]],[2,3]),"Consecutive ranks:Can all cards be grouped into runs of length k with adjacent difference 1?","Skip ranks:Can all cards be grouped into runs of length k with adjacent difference 2?","The smallest remaining card must start a group.", """
step = 1|step = 2
counts = {x:a.count(x) for x in a}
for x in sorted(counts):
    while counts[x]:
        for j in range(k):
            y = x+step*j
            if not counts.get(y): return False
            counts[y] -= 1
return True""","Use each card once. Return a boolean. k ≥ 1.")
family(131,"rows, target",cross([[[1,3,2],[3,2,1],[1,1,1]],[[3,3,3],[2,1,2]],[[1,2,3],[3,2,1]],[[2,2,1],[1,2,2]]],[[2,2,2],[3,3,3],[1,2,1],[1,1,1]]),"Merge maxima:Can a nonempty subset produce target by taking the maximum in each column?","Merge minima:Can a nonempty subset produce target by taking the minimum in each column?","Discard rows that would overshoot any coordinate. Check the remaining extremes.", """
op = max|op = min
valid = [r for r in rows if all(op(x,y)==y for x,y in zip(r,target))]
return bool(valid) and [op(col) for col in zip(*valid)]==target""","Every row has three integers. Return a boolean.")
family(132,"s",words,"Partition sizes:Split into as many consecutive pieces as possible with each letter confined to one piece. Return lengths.","Cut indices:Split into as many consecutive pieces as possible with each letter confined to one piece. Return the start indices of pieces after the first.","Close the current piece only after the final occurrence of every letter you have seen.", """
last = {c:i for i,c in enumerate(s)}
start = end = 0
out = []
for i,c in enumerate(s):
    end = max(end,last[c])
    if i==end:
        out.append(i-start+1)|if i+1<len(s): out.append(i+1)
        start = i+1
return out""","Use zero-based indices, in order.")
family(133,"s",parens+['(*)','*','(*))','**','((*','((**))','(*)(*)','(*()','*()**'],"Optional stars:Can stars stand for either parenthesis or an empty string to make a balanced string?","Mandatory stars:Can each star become exactly one parenthesis to make a balanced string?","Track reachable balances and immediately discard negative values.", """
balances = {0}
choices = [-1,0,1]|choices = [-1,1]
for c in s:
    add = choices if c=='*' else [1 if c=='(' else -1]
    balances = {b+x for b in balances for x in add if b+x>=0}
return 0 in balances""","Only (, ) and * appear. Return a boolean.")
intervals=[[[1,3],[3,5],[5,6]],[[2,6],[1,2],[5,8]],[[0,1],[3,4]],[[2,7],[3,4],[5,6]],[[1,3],[1,2]],[[2,4]],[[1,2],[2,3]],[[2,4],[1,2],[2,3]],[[1,4],[2,5],[4,6],[5,7]],[[0,3],[1,4],[2,6]]]
bounds="Pairs [start,end] with start < end."
merge="""out = []
for a,b in sorted(intervals):
    if not out or a>out[-1][1]:|if not out or a>=out[-1][1]:
        out.append([a,b])
    else:
        out[-1][1] = max(out[-1][1],b)
return out"""
family(134,"intervals, new",cross([[[1,2],[4,6]],[[2,4]],[[1,3],[5,7]]],[[2,4],[1,2],[3,6],[2,5]]),"Touch joins:Insert new and merge both touching and overlapping intervals.","Touch separates:Insert new and merge only positive-length overlaps.","Compare each start to the furthest covered endpoint.","intervals.append(new)\n"+merge,bounds+" Return merged pairs in order.")
family(135,"intervals",intervals,"Closed ranges:Return sorted merged ranges, merging at touching endpoints.","Open ranges:Return sorted merged ranges, keeping touching endpoints separate.","An interval entirely inside another must not shrink its right boundary.",merge,bounds)
for rank,goal,ret in [(136,"Minimum number of ranges to remove so the survivors are compatible.","return len(intervals)-kept"),(137,"Can one person attend every meeting?","return kept==len(intervals)")]:
    family(rank,"intervals",intervals,"Instant transition:"+goal+" Touching is allowed.","Required gap:"+goal+" Touching is forbidden.","Select the earliest finishing compatible interval to leave the most room.", """
end = -float('inf')
kept = 0
for a,b in sorted(intervals,key=lambda pair:pair[1]):
    if a>=end:|if a>end:
        kept += 1
        end = b
"""+ret,bounds)
family(138,"intervals",intervals,"Immediate reuse:Minimum rooms if a room can be reused exactly when the last meeting ends.","Delayed reuse:Minimum rooms if a room can be reused only after the last end time.","At equal times, decide whether an arrival or departure happens first.", """
events = []
for a,b in intervals:
    events.append((a,1))
    events.append((b,-1))
events.sort()|events.sort(key=lambda event:(event[0],-event[1]))
live = best = 0
for _,x in events:
    live += x
    best = max(live,best)
return best""",bounds)
family(139,"ranges, queries",cross(intervals,[[1,2,3,6],[0,4,5]]),"Tightest cover:For each query return the shortest containing interval length.","Widest cover:For each query return the longest containing interval length.","Filter intervals by containment before taking the requested extreme.", """
out = []
for x in queries:
    sizes = [b-a+1 for a,b in ranges if a<=x<=b]
    out.append(min(sizes) if sizes else -1)|out.append(max(sizes) if sizes else -1)
return out""","Closed integer ranges [a,b] of length b−a+1. Return -1 if uncovered. At most 200 intervals and queries.")
family(140,"a",nums,"Odd copies:Return all values with odd multiplicity, sorted.","Singletons:Return all values appearing exactly once, sorted.","Parity can lose information about larger counts.", """
counts = {}
for x in a: counts[x] = counts.get(x,0)+1
return sorted(x for x in counts if counts[x]%2)|return sorted(x for x in counts if counts[x]==1)""","Return a list of distinct integers.")
bits=[0,1,2,3,4,5,6,7,8,11,12,15,16,19,22,31,32,127,128,255]
family(141,"n",bits,"Bit weight:Count one bits of n.","One runs:Count maximal groups of consecutive one bits in n.","Scan low bits first and remember the previous bit.", """
total = prev = 0
while n:
    x = n & 1
    total += x|total += x and not prev
    prev = x
    n >>= 1
return total""","Unsigned 32-bit integer. Return 0 for zero.")
family(142,"n",bits[:14],"Even parity:List numbers from 0 to n with an even number of one bits.","Odd parity:List numbers from 0 to n with an odd number of one bits.","Removing the last bit either preserves or toggles parity.", """
odd = [0]
for i in range(1,n+1):
    odd.append(odd[i>>1] ^ (i&1))
return [i for i in range(n+1) if not odd[i]]|return [i for i in range(n+1) if odd[i]]""","Ascending order. 0 ≤ n ≤ 1000.")
family(143,"n",bits,"Byte reversal:Reverse all eight bits, including leading zeros.","Significant bits:Reverse only the binary digits up to the highest set bit.","Choose a fixed width or stop when no nonzero bits remain.", """
out = 0
for _ in range(8):|while n:
    out = (out<<1)+(n&1)
    n >>= 1
return out""","0 ≤ n ≤ 255. Return an integer. Zero maps to zero.")
family(144,"a",[[i for i in range(6) if i not in (x,y)] for x in range(6) for y in range(x+1,6)],"Lower gap:Return the smaller of the two missing integers.","Upper gap:Return the larger of the two missing integers.","The universe contains exactly two more values than the array.", """
seen = set(a)
gaps = [x for x in range(len(a)+2) if x not in seen]
return gaps[0]|return gaps[1]""","Distinct entries from 0 through len(a)+1 inclusive.")
family(145,"x, y",cross(bits,[1,7,126,255]),"Wrapping byte:Add unsigned bytes and wrap at 256.","Saturating byte:Add unsigned bytes and cap the result at 255.","Use XOR for the partial sum and shift common bits to carry.", """
while y:
    x,y = x^y,(x&y)<<1
return x&255|return min(x,255)""","Return an integer without using + or −.")
family(146,"n",[-123,120,-100,0,77,-402,1234,9876,-105,1009,9012],"Overflow reset:Reverse the decimal digits. Return 0 if the magnitude exceeds 999.","Overflow clamp:Reverse the decimal digits. Cap the final magnitude at 999.","Handle the sign separately and test the reversed magnitude.", """
x = int(''.join(reversed(str(abs(n)))))
if x>999:
    x = 0|x = 999
return -x if n<0 else x""","Preserve sign. Drop leading zeros.")


matrix=grids+[[[1,2,3],[4,5,6]],[[1,2],[3,4]],[[1,2,0],[4,5,6],[7,0,9]],[[1,0,2],[3,4,5],[6,7,8]]]
family(147,"g",matrix,"Clockwise:Return the matrix after a clockwise quarter turn.","Counterclockwise:Return the matrix after a counterclockwise quarter turn.","Transpose, then reverse either the row order or the elements inside each row.", """
rows = [list(col) for col in zip(*g)]
return [row[::-1] for row in rows]|return rows[::-1]""","Nonempty rectangular matrix.")
family(148,"g",matrix,"Clockwise spiral:Return cells spiraling inward clockwise from the top left.","Reverse direction:Return cells spiraling inward counterclockwise from the top left.","Transposing the starting matrix changes the direction of the spiral.", """
pass|g = [list(col) for col in zip(*g)]
out = []
while g:
    out.extend(g.pop(0))
    g = [list(col) for col in zip(*g)][::-1]
return out""","Nonempty rectangular matrix. Return a flat list.")
family(149,"g",matrix,"Cross clearing:Set a cell to 0 if its original row or column contains a zero.","Intersection clearing:Set a cell to 0 if both its original row and column contain a zero.","Mark original zero rows and columns before updating cells.", """
cols = [0 in col for col in zip(*g)]
for row in g:
    clear = 0 in row
    for j in range(len(row)):
        if clear or cols[j]:|if clear and cols[j]:
            row[j] = 0
return g""","Return the resulting rectangular matrix.")
family(150,"n",list(range(1,41)),"Square digits:Does repeatedly summing squared decimal digits eventually reach 1?","Cubed digits:Does repeatedly summing cubed decimal digits eventually reach 1?","A repeated state makes the remaining trajectory periodic.", """
seen = set()
while n!=1 and n not in seen:
    seen.add(n)
    n = sum(int(c)**2 for c in str(n))|n = sum(int(c)**3 for c in str(n))
return n==1""","Positive integer. Return a boolean.")
family(151,"digits",nums+[[9],[9,9],[1,9],[9,9,9],[1,9,9]],"Unlimited width:Add 1 to the decimal digits and allow a new leading digit.","Fixed width:Add 1 to the decimal digits with wraparound, preserving the number of digits.","Propagate a carry from the end and decide how to handle overflow.", """
for i in range(len(digits)-1,-1,-1):
    digits[i] = (digits[i]+1)%10
    if digits[i]: return digits
return [1]+digits|return digits""","Most significant digit first. Return a list of digits.")
family(152,"x, n",cross([0,1,2,3,-2,5],[0,1,3,4,7]),"Exact power:Return x raised to n without using built-in powers.","Last digit:Return the nonnegative remainder of x raised to n modulo 10 without using built-in powers.","Square the base and halve the exponent each iteration.", """
ans = 1
while n:
    if n%2: ans *= x
    x *= x
    pass|ans %= 10; x %= 10
    n //= 2
return ans""","Integers. n ≥ 0. Define x⁰ as 1. Result fits in 32 bits.")
family(153,"a, b",cross(['12','9','91','111','100','0'],['3','14','17','0']),"Decimal product:Return the full decimal product as a string.","Trailing digits:Return the last two digits of the product as a string, padding with zeros on the left.","Accumulate digit products by position, then normalize carries.", """
out = [0]*(len(a)+len(b))
for i,x in enumerate(a):
    for j,y in enumerate(b):
        out[i+j+1] += int(x)*int(y)
for i in range(len(out)-1,0,-1):
    out[i-1] += out[i]//10
    out[i] %= 10
s = ''.join(str(v) for v in out)
return s.lstrip('0') or '0'|return s[-2:]""","Nonnegative decimal strings. Only convert individual digits to integers.")
family(154,"points, q",cross([[[0,1],[1,0],[1,1]],[[0,1],[0,1],[1,0],[1,1]],[[0,0],[1,0],[0,1],[1,1],[0,0]],[[0,1],[2,0],[2,1]],[[1,0],[0,1],[1,1],[1,1],[1,1]]],[[0,0],[1,1],[1,0]]),"Count copies:Count axis-aligned squares using query point q as one corner. Each stored copy is a separate choice.","Distinct squares:Count geometrically distinct axis-aligned squares using q as one corner.","Choose the opposite corner first. The two remaining corners are forced.", """
x,y = q
counts = {}
for a,b in points:
    counts[a,b] = counts.get((a,b),0)+1|counts[a,b] = 1
ans = 0
for a,b in counts:
    if abs(x-a)==abs(y-b) and x!=a:
        ans += counts[a,b]*counts.get((a,y),0)*counts.get((x,b),0)
return ans""","The three other corners must come from points. Side length must be positive.")
family(155,"words",strings+[[],[''],['#','3#',''],['hello world','12','a#b']],"Length prefix:Encode each word as its decimal length, then #, then the word. Concatenate without separators.","Escape framing:Encode # as #h inside each word. End each word with #e. Concatenate the results.","Consider the boundary between an escaped character and the next record.", """
out = ''
for w in words:
    out += str(len(w))+'#'+w|out += w.replace('#','#h')+'#e'
return out""","ASCII strings, possibly empty. Return a string.")
rooms=[[[0,1,1],[1,-1,1]],[[0,-1,1]],[[1]],[[0]],[[1,0,1],[1,1,1]],[[0,-1,1],[1,1,1]],[[1,1,1],[1,-1,0]],[[0,1,0]],[[1,0],[0,1]]]
bfs="""todo = [(i,j) for i in range(m) for j in range(n) if g[i][j]==SOURCE]
dist = {cell:0 for cell in todo}
head = 0
while head<len(todo):
    i,j = todo[head]
    head += 1
    for a,b in moves:
        x,y = i+a,j+b
        if 0<=x<m and 0<=y<n and g[x][y]==1 and (x,y) not in dist:
            dist[x,y] = dist[i,j]+1
            todo.append((x,y))
"""
family(156,"g",rooms,"Nearest gate:Replace each reachable room by its distance to the nearest gate. Use -2 for unreachable rooms.","Cut off:Count rooms that cannot reach any gate.","Initialize a breadth-first search from every gate simultaneously.",dirs+bfs.replace("SOURCE","0")+"""return [[dist.get((i,j),-1 if g[i][j]==-1 else -2) for j in range(n)] for i in range(m)]|return sum(g[i][j]==1 and (i,j) not in dist for i in range(m) for j in range(n))""","0 gate, -1 wall, 1 room. Four-way movement. Keep walls and gates unchanged in grid output.")
family(157,"g",[[[2 if x==0 else 0 if x==-1 else x for x in row] for row in g] for g in rooms]+[[[2,1],[1,1]]],"Full spread:Minutes to infect every fresh orange. Return -1 if any stay fresh.","Partial spread:Minutes until the last reachable fresh orange is infected. Ignore isolated ones.","Process all initial infections simultaneously. Track cells the wave never visits.",dirs+bfs.replace("SOURCE","2")+"""if any(g[i][j]==1 and (i,j) not in dist for i in range(m) for j in range(n)): return -1|pass
return max(list(dist.values())+[0])""","0 empty, 1 fresh, 2 infected. Four-way spread each minute. Return 0 if no changes are needed.")
family(158,"tickets",[[['J','A'],['A','J'],['J','B'],['B','J']], [['J','B'],['J','A'],['A','J']],[['J','B']],[['A','B']],[['J','A'],['J','B']],[['J','A'],['A','J'],['J','J']],[['J','A'],['A','J'],['J','A']],[['J','B'],['B','C'],['C','J'],['J','A'],['A','J']]],"Earliest route:Return the lexicographically smallest itinerary using every ticket exactly once.","Latest route:Return the lexicographically largest itinerary using every ticket exactly once.","Try destinations in order, backtracking when the remaining tickets become unreachable.", """
tickets.sort()|tickets.sort(reverse=True)
def walk(path,left):
    if not left: return path
    for i,(a,b) in enumerate(left):
        if a==path[-1]:
            result = walk(path+[b],left[:i]+left[i+1:])
            if result: return result
    return []
return walk(['J'],tickets)""","Start at J. Directed tickets [from,to]. Return the airport list or [] if impossible. At most 8 tickets.")


# Keep existing IDs and spread related variations across the daily rotation.
def assemble():
    assert set(groups)==set(map(int,catalog))-{55}  # duplicate slug at ranks 8 and 55
    order = list(groups)
    random.Random(150).shuffle(order)
    pack = [groups[r][0] for r in order]
    for original in originals:
        matches = [v for v in catalog.values() if v["slug"] == original["slug"]]
        original.update(family=original["title"],variant="Original",difficulty="Medium",
                        topic=matches[0]["topic"] if matches else ("DP_2D" if original["id"]=="paths" else "ARRAY_HASHING"))
        pack.append(original)
    pack.extend(groups[r][1] for r in order)
    assert len({p['id'] for p in pack})==len(pack)
    for item in pack:
        args = [test[0] for test in item['tests']]
        want = [test[1] for test in item['tests']]
        assert evaluate(item['solution'],args)==want,item['id']
        bad = evaluate(item['bug'],args)
        assert bad[item["caseIndex"]] != want[item["caseIndex"]],item["id"]
    return pack

if __name__=='__main__':
    import sys
    pack = assemble()
    source = '[\n'+',\n'.join(json.dumps(p,ensure_ascii=False,separators=(',',':')) for p in pack)+'\n]\n'
    if '--check' in sys.argv:
        assert dest.read_text(encoding='utf8')==source,'Rebuild interviews.json'
    else:
        dest.write_bytes(source.encode('utf8'))
    print(len(groups),'families,',len(pack),'interviews,',sum(len(p['tests']) for p in pack),'cases')

