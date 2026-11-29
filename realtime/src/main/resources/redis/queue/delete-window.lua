local window = redis.call('HMGET', KEYS[1], 'startsAt', 'endsAt')
redis.call('DEL', KEYS[1])
return window
