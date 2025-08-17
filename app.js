const express = require('express')
const {open} = require('sqlite')
const sqlite3 = require('sqlite3')
const bcrypt = require('bcrypt')
const jwt = require('jsonwebtoken')
const path = require('path')

const app = express()
app.use(express.json())
let db = null

const initializingDbAndServer = async () => {
  const dbPath = path.join(__dirname, 'twitterClone.db')
  db = await open({
    filename: dbPath,
    driver: sqlite3.Database,
  })
  app.listen(3000, async () => {
    console.log('Server Start Running at :- http://localhost:3000/')
  })
}
initializingDbAndServer()

////

const authenticationCheck = (request, response, next) => {
  const authHeader = request.headers['authorization']

  if (!authHeader) {
    return response.status(401).send('Invalid JWT Token')
  }

  const token = authHeader.split(' ')[1]

  jwt.verify(token, 'mySecretCode', (error, payload) => {
    if (error) {
      return response.status(401).send('Invalid JWT Token')
    } else {
      request.user = payload
      request.userId = payload.userId
      next()
    }
  })
}

//API1
app.post('/register/', async (request, response) => {
  const {username, password, name, gender} = request.body
  const personCheck = `
  SELECT * FROM user WHERE username = '${username}';`
  const dbResponse = await db.get(personCheck)
  if (dbResponse !== undefined) {
    response.status(400)
    response.send('User already exists')
  } else {
    if (password.length < 6) {
      response.status(400)
      response.send('Password is too short')
    } else {
      const passwordBcrypted = await bcrypt.hash(password, 10)
      const personAddQuery = `
      INSERT INTO user(username, password, name, gender)
      VALUES('${username}','${passwordBcrypted}', '${name}', '${gender}')
      `
      await db.run(personAddQuery)
      response.status(200)
      response.send('User created successfully')
    }
  }
})
//API2
app.post('/login/', async (request, response) => {
  const {username, password} = request.body
  const sqlQuery = `
  SELECT * FROM user WHERE username = '${username}';`
  const personCheck = await db.get(sqlQuery)
  if (personCheck === undefined) {
    response.status(400)
    response.send('Invalid user')
  } else {
    const passwordCheck = await bcrypt.compare(password, personCheck.password)
    if (passwordCheck === false) {
      response.status(400)
      response.send('Invalid password')
    } else {
      const payload = {
        username: personCheck.username,
        userId: personCheck.user_id,
      }
      const jwtToken = jwt.sign(payload, 'mySecretCode')

      response.send({jwtToken})
    }
  }
})

const getFollowingUserId = async username => {
  const sqlQuery = `
  SELECT following_user_id FROM follower INNER JOIN user ON user.user_id = follower.follower_user_id WHERE user.username = '${username}';
  `
  const bdResponse = await db.all(sqlQuery)
  const userIds = bdResponse.map(obj => obj.following_user_id)
  return userIds
}

////
const tweetAccessVerification = async (request, response, next) => {
  const {tweetId} = request.params
  const {userId} = request
  const tweetQuery = `SELECT user_id FROM tweet WHERE tweet_id = ${tweetId};`
  const tweet = await db.get(tweetQuery)
  if (!tweet) {
    response.status(401).send('Invalid Request')
    return
  }
  const accessQuery = `
    SELECT * FROM follower 
    WHERE follower_user_id = ${userId} 
    AND following_user_id = ${tweet.user_id};
  `
  const access = await db.get(accessQuery)

  if (tweet.user_id === userId || access !== undefined) {
    next()
  } else {
    response.status(401).send('Invalid Request')
  }
}

//API 3
app.get(
  '/user/tweets/feed/',
  authenticationCheck,
  async (request, response) => {
    const {userId} = request
    const followingPeopleQuery = `
  SELECT following_user_id FROM follower WHERE follower_user_id = ${userId};
`
    const followingPeople = await db.all(followingPeopleQuery)
    const followingIds = followingPeople
      .map(user => user.following_user_id)
      .join(',')

    const sqlQuery = `
  SELECT user.username, tweet.tweet, tweet.date_time AS dateTime 
  FROM tweet 
  INNER JOIN user ON tweet.user_id = user.user_id 
  WHERE tweet.user_id IN (${followingIds})
  ORDER BY tweet.date_time DESC 
  LIMIT 4;
`
    const result = await db.all(sqlQuery)
    response.send(result)
  },
)

//API4
app.get('/user/following/', authenticationCheck, async (request, response) => {
  const {username, userId} = request
  const getFollowingUserQuery = `
    SELECT name FROM follower INNER JOIN user ON user.user_id = follower.following_user_id WHERE follower_user_id = ${userId};
    `
  const dbResponse = await db.all(getFollowingUserQuery)
  response.send(dbResponse)
})

//API5
app.get('/user/followers/', authenticationCheck, async (request, response) => {
  const {username, userId} = request
  const sqlQuery = `
    SELECT DISTINCT name FROM follower INNER JOIN user ON user.user_id = follower.follower_user_id WHERE following_user_id = ${userId}
    ;`
  const dbResponse = await db.all(sqlQuery)
  response.send(dbResponse)
})
//API6
app.get(
  '/tweets/:tweetId/',
  authenticationCheck,
  tweetAccessVerification,
  async (request, response) => {
    const {username, userId} = request
    const {tweetId} = request.params
    const sqlQuery = `
  SELECT tweet,(SELECT COUNT() FROM like WHERE tweet_id = ${tweetId}) AS likes,(SELECT COUNT() FROM reply WHERE tweet_id = ${tweetId}) AS replies,
  date_time AS dateTime FROM tweet WHERE tweet.tweet_id = ${tweetId};
  `
    const dbResponse = await db.get(sqlQuery)
    response.send(dbResponse)
  },
)
//API 7

app.get(
  '/tweets/:tweetId/likes/',
  authenticationCheck,
  tweetAccessVerification,
  async (request, response) => {
    const {tweetId} = request.params
    const sqlQuery = `
  SELECT username FROM user INNER JOIN like ON user.user_id = like.user_id
  WHERE tweet_id = ${tweetId};
  `
    const dbResponse = await db.all(sqlQuery)
    const usersArray = dbResponse.map(eachUser => eachUser.username)
    response.send({likes: usersArray})
  },
)

//API 8

app.get(
  '/tweets/:tweetId/replies/',
  authenticationCheck,
  tweetAccessVerification,
  async (request, response) => {
    const {tweetId} = request.params
    const sqlQuery = `
  SELECT name, reply FROM user INNER JOIN reply ON user.user_id = reply.user_id
  WHERE tweet_id = ${tweetId};
  `
    const dbResponse = await db.all(sqlQuery)
    response.send({replies: dbResponse})
  },
)
//API 9

app.get('/user/tweets/', authenticationCheck, async (request, response) => {
  const {userId} = request
  const sqlQuery = `
  SELECT tweet, COUNT(DISTINCT like_id) AS likes,
  COUNT(DISTINCT reply_id) AS replies,
  date_time AS dateTime
  FROM tweet LEFT JOIN reply ON tweet.tweet_id = reply.tweet_id LEFT JOIN like ON tweet.tweet_id = like.tweet_id
  WHERE tweet.user_id = ${userId}
  GROUP BY tweet.tweet_id;
  `
  const dbResponse = await db.all(sqlQuery)
  response.send(dbResponse)
})
//API 10
app.post('/user/tweets/', authenticationCheck, async (request, response) => {
  const {tweet} = request.body
  const userId = parseInt(request.userId)
  const dateTime = new Date().toJSON().substring(8, 19).replace('T', ' ')
  const sqlQuery = `
  INSERT INTO tweet(tweet,user_id,date_time)
  VALUES('${tweet}',${userId},'${dateTime}');
  `
  await db.run(sqlQuery)
  response.send('Created a Tweet')
})

//API 11

app.delete(
  '/tweets/:tweetId/',
  authenticationCheck,
  tweetAccessVerification,
  async (request, response) => {
    const {tweetId} = request.params
    const {userId} = request
    const sqlQuery = `
  SELECT * FROM tweet WHERE user_id = ${userId} AND tweet_id = ${tweetId};
  `
    const tweet = await db.get(sqlQuery)
    if (tweet === undefined) {
      response.status(401)
      response.send('Invalid Request')
    } else {
      const delet = `
    DELETE FROM tweet WHERE tweet_id= ${tweetId};
    `
      await db.run(delet)
      response.send('Tweet Removed')
    }
  },
)
module.exports = app
