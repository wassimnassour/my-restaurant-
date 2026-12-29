FROM node:24-alpine AS ui
WORKDIR /ui
COPY ui/package*.json ./
RUN npm ci --legacy-peer-deps
COPY ui/ .
RUN npm run build
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml .
COPY src src
COPY --from=ui /src/main/resources/static src/main/resources/static
RUN --mount=type=cache,target=/root/.m2 mvn -B package -DskipTests
FROM eclipse-temurin:21-jre
COPY --from=build /app/target/snak-1.0.jar /app.jar
USER 10001
ENTRYPOINT ["java","-jar","/app.jar"]
