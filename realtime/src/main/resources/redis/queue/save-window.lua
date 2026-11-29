redis.call('HSET', KEYS[1], 'startsAt', ARGV[1], 'endsAt', ARGV[2])
redis.call('PEXPIRE', KEYS[1], ARGV[3])
return 1
