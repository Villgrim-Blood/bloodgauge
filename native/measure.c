// Linux-only launcher. The benchmark writes JSON on stdout. Measurement uses fd 3.
#define _GNU_SOURCE
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <sys/types.h>
#include <sys/resource.h>
#include <sys/wait.h>
#include <unistd.h>

int main(int argc,char **argv) {
 if(argc<2)return 2;
 struct timespec a,b;
 struct rusage r;
 int status;
 if(clock_gettime(CLOCK_MONOTONIC,&a)!=0)return 2;
 pid_t pid=fork();
 if(pid<0)return 2;
 if(pid==0){close(3);execvp(argv[1],argv+1);perror("execvp");_exit(127);}
 pid_t waited;
 do{waited=wait4(pid,&status,0,&r);}while(waited<0&&errno==EINTR);
 if(waited<0||clock_gettime(CLOCK_MONOTONIC,&b)!=0)return 2;
 long long ns=(b.tv_sec-a.tv_sec)*1000000000LL+b.tv_nsec-a.tv_nsec;
 if(dprintf(3,"{\"wall_ns\":%lld,\"rss_kib\":%ld}\n",ns,r.ru_maxrss)<0)return 2;
 if(WIFEXITED(status))return WEXITSTATUS(status);
 if(WIFSIGNALED(status))return 128+WTERMSIG(status);
 return 2;
}
