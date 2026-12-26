package com.indoorpath;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class IndoorPathApplication {

    public static void main(String[] args) {
        SpringApplication.run(IndoorPathApplication.class, args);
    }
}
