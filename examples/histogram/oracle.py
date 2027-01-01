#!/usr/bin/env python3
"""Independent oracle: sort the values and use binary search, not the benchmark's histogram."""
import bisect, json, sys

def expected(n,seed,rounds):
    if not (1<=n<=2_000_000 and 1<=seed<=1_000_000 and 1<=rounds<=200):
        raise ValueError('outside fixture bounds')
    v=sorted(((i*48271+seed*73)%2147483647)%256 for i in range(n))
    total=sum(v)
    med2=v[(n-1)//2]+v[n//2]
    def chk(j):
        above=n-bisect.bisect_right(v,64+j%129)
        return total+31*above+7*med2
    return dict(count=n,sum=total,above=n-bisect.bisect_right(v,127),median_twice=med2,
                warm_checksum=sum(chk(j) for j in range(10)),round_checksum=sum(chk(j) for j in range(rounds)))
if __name__=='__main__':
    print(json.dumps(expected(*map(int,sys.argv[1:]))))
