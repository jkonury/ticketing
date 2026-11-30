-- KEYS[1]=queue:admission:<token>
return redis.call('PEXPIRETIME', KEYS[1])
