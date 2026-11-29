-- CPU 를 RAM 과 같게: RAM 1GB 당 1 vCPU (100%). 이미 더 큰 CPU 는 그대로 둔다
UPDATE "resource_pools" SET "cpu_percent" = ("memory_mb" / 1024) * 100 WHERE "cpu_percent" < ("memory_mb" / 1024) * 100;
